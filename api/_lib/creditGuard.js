import { AsyncLocalStorage } from 'node:async_hooks';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { getVerifiedSession } from './authSession.js';
import { getLocalSql } from './localDb.js';
import { getMempaSqlClient } from './mempaDb.js';
import { getSarvamConfig, readJsonBody } from './sarvamClient.js';
import { PLANS, planAllows, planOf, settingFor } from './plans.js';

/**
 * Keeps the Sarvam bill inside a daily budget.
 * Every paid request sets its cost aside first, so many requests at once cannot slip past the limit.
 * Amounts are in thousandths of a rupee.
 */
const RUPEE = 1000;
const GST = 1.18;

/** Rupees a day. Guests cannot use the whole budget, so people who signed in are not locked out by a busy day. A network can be a whole room on one Wi-Fi. */
export function dailyLimits() {
  const set = Number(process.env.MEMPA_DAILY_RUPEES);
  const site = Number.isFinite(set) && set >= 0 && process.env.MEMPA_DAILY_RUPEES ? set : 100;
  return { site, guests: site * 0.7, network: site * 0.5, guest: Math.min(5, site), member: Math.min(15, site) };
}

/** Rupees a day set aside for one signed-in reader, from MEMPA_MEMBER_RUPEES="name@example.com:100, other@example.com:50". */
export function ownAllowance(email) {
  const set = settingFor(email, process.env.MEMPA_MEMBER_RUPEES);
  const rupees = set === null ? NaN : Number(set);
  return Number.isFinite(rupees) && rupees >= 0 ? rupees : null;
}

const scramble = (value) =>
  crypto
    .createHmac('sha256', process.env.AUTH_SESSION_SECRET || process.env.SARVAM_API_KEY || 'mempa-local-dev')
    .update(`credits:${value}`)
    .digest('hex')
    .slice(0, 24);
const networkOf = (req) => scramble(String(req.headers?.['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim());
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
/** A month is counted under its first day, so it is still kept on its last one. */
const thisMonth = () => `${today().slice(0, 8)}01`;
/** Sorts after every date, so clearing out old days never gives anyone a second trial. */
const ONCE = 'once';

// ---- What a request costs (docs.sarvam.ai pricing, before GST) ----

/** Seconds of speech. The file's own header is only trusted for uncompressed sound; anything else is counted as long. */
export function secondsOf(bytes) {
  if (bytes.length > 44 && bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.readUInt16LE(20) === 1) {
    const perSecond = bytes.readUInt32LE(24) * bytes.readUInt16LE(22) * (bytes.readUInt16LE(34) / 8);
    if (perSecond >= 8000) return bytes.length / perSecond;
  }
  return bytes.length / 2000;
}

const PAGE = /\/Type\s*\/Page(?![a-zA-Z])/g;
/** Pages in a PDF, including those listed inside its compressed parts. */
export function pagesOf(bytes) {
  const raw = bytes.toString('latin1');
  if (!raw.startsWith('%PDF')) return 1;
  let pages = (raw.match(PAGE) || []).length;
  for (const found of raw.matchAll(/\/ObjStm\b[\s\S]{0,300}?stream\r?\n/g)) {
    const start = found.index + found[0].length;
    const end = raw.indexOf('endstream', start);
    try {
      const text = zlib.inflateSync(bytes.subarray(start, end), { maxOutputLength: 20_000_000, finishFlush: zlib.constants.Z_SYNC_FLUSH });
      pages += (text.toString('latin1').match(PAGE) || []).length;
    } catch {
      // Not a part we can read.
    }
  }
  return pages || 20;
}

const chatCost = (input, output) => (input * 10 + output * 25) / 1_000_000;

/** The most this request can cost, in rupees. Asking how a job is going is free. */
export async function costOf(url, options = {}) {
  if ((options.method || 'GET') === 'GET') return 0;
  const path = new URL(url).pathname;
  if (options.body instanceof FormData) {
    const file = options.body.get('file');
    const bytes = file ? Buffer.from(await file.arrayBuffer()) : Buffer.alloc(0);
    if (path.endsWith('/speech-to-text')) return (secondsOf(bytes) / 60) * 0.49;
    if (path.includes('/doc-ai/')) return pagesOf(bytes) * 0.5;
    return 0.5;
  }
  const text = String(options.body || '');
  let body = {};
  try {
    body = JSON.parse(text);
  } catch {
    // Counted by its length below.
  }
  if (path.endsWith('/text-to-speech')) {
    const perThousand = String(body.model || '').includes('v4-flash') ? 2 : 3;
    return (String(body.text || '').length / 1000) * perThousand;
  }
  if (path.endsWith('/translate')) return (String(body.input || body.text || '').length / 1000) * 2;
  if (path.endsWith('/systemone')) return (text.length / 1_000_000) * 4;
  if (path.endsWith('/chat/completions')) return chatCost(text.length / 2, Number(body.max_tokens) || 2000);
  return 0.5;
}

/** What it really cost, when Sarvam says so. */
function realCost(url, data, reserved) {
  const usage = data?.usage;
  if (!usage || !url.includes('/chat/completions')) return reserved;
  return chatCost(Number(usage.prompt_tokens) || 0, Number(usage.completion_tokens) || 0);
}

// ---- What has been used ----
const memory = (globalThis.__mempaCreditUse ||= new Map());
const keyOf = (r) => `${r.day}|${r.who}`;
const memoryBook = {
  take: async (rows, amount) => {
    const blocked = rows.filter((r) => (memory.get(keyOf(r)) || 0) + amount > r.cap);
    if (blocked.length) return blocked.map((r) => r.who);
    rows.forEach((r) => memory.set(keyOf(r), (memory.get(keyOf(r)) || 0) + amount));
    return [];
  },
  adjust: async (rows, change) => rows.forEach((r) => memory.has(keyOf(r)) && memory.set(keyOf(r), Math.max(0, memory.get(keyOf(r)) + change))),
  spent: async (r) => memory.get(keyOf(r)) || 0,
};

/** Each row is { day, who, cap }, where day can also be the month or the one-time trial. */
export function sqlBook(sql) {
  const adjust = async (rows, change) => {
    if (rows.length && change)
      await sql`UPDATE mempa.credit_use AS c SET spent = GREATEST(0, c.spent + ${change}::int) FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS r(day TEXT, who TEXT) WHERE c.day = r.day AND c.who = r.who`;
  };
  return {
    adjust,
    spent: async (r) => Number((await sql`SELECT spent FROM mempa.credit_use WHERE day = ${r.day} AND who = ${r.who}`)[0]?.spent) || 0,
    /** Returns who is over their limit. Nothing is kept unless everyone has room. */
    take: async (rows, amount) => {
      const kept = await sql`
        INSERT INTO mempa.credit_use (day, who, spent, cap)
        SELECT r.day, r.who, ${amount}::int, r.cap FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS r(day TEXT, who TEXT, cap INTEGER)
        WHERE r.cap >= ${amount}::int
        ON CONFLICT (day, who) DO UPDATE SET spent = credit_use.spent + EXCLUDED.spent, cap = EXCLUDED.cap
        WHERE credit_use.spent + EXCLUDED.spent <= EXCLUDED.cap
        RETURNING who`;
      const whos = kept.map((r) => r.who);
      const blocked = rows.filter((r) => !whos.includes(r.who));
      if (blocked.length) await adjust(rows.filter((r) => whos.includes(r.who)), -amount);
      else if (Math.random() < 0.01) await sql`DELETE FROM mempa.credit_use WHERE day < ${new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10)}`;
      return blocked.map((r) => r.who);
    },
  };
}

let warned = false;
/** If the database is away, each server keeps its own count, so there is always a limit. */
async function withBook(run) {
  try {
    const sql = (await getMempaSqlClient()) || (await getLocalSql());
    if (sql) return await run(sqlBook(sql));
  } catch (err) {
    if (!warned) console.error('[credits] database:', err instanceof Error ? err.message : err);
    warned = true;
  }
  return run(memoryBook);
}

// ---- Who is asking ----
const current = new AsyncLocalStorage();
const SITE = 'site';

export function peopleFor(req, session) {
  const limits = dailyLimits();
  const row = (who, rupees, day = today()) => ({ day, who, cap: Math.round(rupees * RUPEE) });
  const site = row(SITE, limits.site);
  if (session && session.provider !== 'demo') {
    const id = scramble(session.sub);
    const own = ownAllowance(session.email);
    // Paid plans and named allowances are on top of the site's budget, so a busy day on Free never silences them.
    if (own !== null) return [row(`member:${id}`, own)];
    const plan = PLANS[planOf(session)];
    return plan.monthRupees ? [row(`plan:${id}`, plan.monthRupees, thisMonth())] : [site, row(`member:${id}`, limits.member), row(`trial:${id}`, plan.trialRupees, ONCE)];
  }
  const network = networkOf(req);
  // A guest pass from before passes had their own number shares one allowance per network.
  const guest = session?.guest ? scramble(session.guest) : `net-${network}`;
  return [site, row('guests', limits.guests), row(`network:${network}`, limits.network), row(`guest:${guest}`, limits.guest)];
}

/** The plan of whoever sent the request being handled. Null when they pay the provider themselves. */
export const currentPlan = () => (current.getStore()?.ownKey ? null : current.getStore()?.plan || 'free');

const callRow = (userId) => ({ day: thisMonth(), who: `calls:${scramble(userId)}`, cap: PLANS.pro.calls });
/** Counts one phone call this month. False when there are none left. */
export const takeCall = async (userId) => (await withBook((book) => book.take([callRow(userId)], 1))).length === 0;
export const giveCallBack = (userId) => withBook((book) => book.adjust([callRow(userId)], -1));

/** For the settings page: the plan, and how much of it is gone. */
export async function planUse(session) {
  const plan = planOf(session);
  const row = peopleFor({}, session).at(-1);
  const [spent, calls] = await withBook((book) => Promise.all([book.spent(row), PLANS[plan].calls ? book.spent(callRow(session.sub)) : 0]));
  return { plan, usedPct: row.cap ? Math.min(100, Math.round((spent / row.cap) * 100)) : 100, calls: PLANS[plan].calls ? { used: calls, of: PLANS[plan].calls } : null };
}

/** Sets the cost aside. Null means go ahead; otherwise why not. */
export async function reserveCredits(url, options) {
  const ctx = current.getStore();
  if (ctx?.ownKey) return { settle: () => {} };
  const reserved = await costOf(url, options);
  if (!reserved) return { settle: () => {} };
  const rows = ctx?.rows || [{ day: today(), who: SITE, cap: Math.round(dailyLimits().site * RUPEE) }];
  const amount = Math.max(1, Math.ceil(reserved * GST * RUPEE));
  const blocked = await withBook((book) => book.take(rows, amount));
  if (blocked.length) {
    // Say the thing that lasts longest first: a used-up trial does not come back tomorrow.
    const isBlocked = (kind) => blocked.some((who) => who.startsWith(kind));
    const refused = isBlocked('trial:') ? 'trial' : isBlocked('plan:') ? 'month' : isBlocked(SITE) ? 'site' : isBlocked('member:') ? 'person' : 'guest';
    if (ctx) ctx.refused = refused;
    console.log(`[credits] refused (${refused}): ${blocked.map((w) => w.split(':')[0]).join(',')}`);
    return { refused };
  }
  if (ctx) ctx.paid += 1;
  return {
    settle: (ok, data) => {
      const real = ok ? Math.ceil(realCost(url, data, reserved) * GST * RUPEE) : 0;
      if (real === amount) return;
      const done = withBook((book) => book.adjust(rows, real - amount)).catch(() => {});
      ctx?.pending.push(done);
    },
  };
}

const MESSAGES = {
  off: 'Mempa’s voice and answers are not switched on here yet. You can still read, plan and tick off chapters.',
  signin: 'Please sign in first.',
  plus: 'This is part of Plus. You can see the plans in Settings.',
  trial: 'You have used your free talks with Mempa. Reading, your plan and distraction detection stay free. Join Plus in Settings to keep talking.',
  month: 'You have used this month’s talks with Mempa. They start again on the 1st.',
  guest: 'That is all the free voice for today. Sign in with Google for more, or keep reading.',
  person: 'That is all the voice for today. You can keep reading.',
  site: 'Mempa has talked a lot today and is resting until tomorrow. You can keep reading.',
};

const isOtherSite = (req) => {
  const origin = req.headers?.origin;
  if (!origin) return false;
  try {
    return new URL(origin).host !== String(req.headers['x-forwarded-host'] || req.headers.host || '');
  } catch {
    return true;
  }
};

/**
 * Wraps a request that spends Sarvam credits.
 * Without an AI key it says so, and never hands back a sample as if it were real. `worksWithoutAi` is for what has an honest answer of its own.
 * `needs` names the plan it takes, for everyone or by what was asked. `otherwise` is a quiet answer for things that run by themselves.
 */
export function withCredits(handler, { needs = null, otherwise = null, worksWithoutAi = false } = {}) {
  return async (req, res) => {
    if (req.method === 'OPTIONS') return handler(req, res);
    const refuse = (status, code) => res.status(status).json({ error: MESSAGES[code] || code, code });
    if (isOtherSite(req)) return refuse(403, 'signin');
    const session = getVerifiedSession(req);
    if (!session) return refuse(401, 'signin');
    const ownKey = Boolean(String(req.headers?.['x-ai-api-key'] || '').trim());
    const plan = planOf(session);
    const needed = typeof needs === 'function' ? needs(readJsonBody(req)) : needs;
    if (needed && !ownKey && !planAllows(plan, needed)) return otherwise ? res.status(200).json(otherwise) : refuse(403, needed);

    if (!worksWithoutAi && !getSarvamConfig(req).hasKey) return otherwise ? res.status(200).json(otherwise) : refuse(503, 'off');

    const ctx = { rows: peopleFor(req, session), plan, ownKey, paid: 0, refused: null, pending: [] };
    // Nothing could be done for them, so say why instead of whatever the handler makes of it.
    const send = res.json.bind(res);
    res.json = (payload) => {
      if (!ctx.refused || ctx.paid) return send(payload);
      res.status(429);
      return send({ error: MESSAGES[ctx.refused], code: ctx.refused });
    };
    await current.run(ctx, () => handler(req, res));
    await Promise.all(ctx.pending);
  };
}

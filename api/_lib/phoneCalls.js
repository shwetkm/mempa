import { sayRead } from './sayRead.js';
import crypto from 'node:crypto';
import { giveCallBack, takeCall as takeMonthlyCall } from './creditGuard.js';
import { getLocalSql } from './localDb.js';
import { sendToDevices } from './push.js';
import { scheduleWake } from './callQueue.js';
import { getMempaSqlClient } from './mempaDb.js';

/**
 * A real phone call from Mempa at reading time, placed by Sarvam Voice Agents.
 * MEMPA_PHONE_CALLS=on places real calls, and only to numbers listed in MEMPA_CALL_NUMBERS.
 * Anything else is practice: no phone rings and nothing is spent.
 */
const env = (name) => (process.env[name] || '').trim();

const NEEDED = ['SARVAM_CALLS_API_KEY', 'SARVAM_CALLS_ORG', 'SARVAM_CALLS_WORKSPACE', 'SARVAM_CALLS_AGENT', 'SARVAM_CALLS_CONNECTION', 'SARVAM_CALLS_FROM'];
export const missingSettings = () => NEEDED.filter((name) => !env(name));

export function callMode() {
  if (env('MEMPA_PHONE_CALLS') === 'on' && !missingSettings().length) return 'on';
  // Visitors to the live site should not see a practice tool.
  return process.env.VERCEL ? 'off' : 'practice';
}

/** Indian mobile numbers only, as +91XXXXXXXXXX. */
export function cleanNumber(input) {
  const digits = String(input || '').replace(/[\s()-]/g, '').replace(/^(\+91|0091|91(?=\d{10}$)|0(?=\d{10}$))/, '');
  return /^[6-9]\d{9}$/.test(digits) ? `+91${digits}` : null;
}

export const isAllowedNumber = (number) =>
  env('MEMPA_CALL_NUMBERS').split(',').map(cleanNumber).filter(Boolean).includes(number);

/** Up to three reading times a day. src/lib/callTimes.ts follows the same rules on screen. */
const MAX_TIMES = 3;

const LANGUAGES = {
  en: ['English', (b, p, m) => `Hello! This is Mempa. It is time for ${b}${p ? `, page ${p}` : ''}. Shall we read for ${m} minutes?`],
  hi: ['Hindi', (b, p, m) => `नमस्ते! मैं Mempa हूँ। ${b}${p ? ` का पेज ${p}` : ''} इंतज़ार कर रहा है। ${m} मिनट पढ़ें?`],
  bn: ['Bengali', (b, p, m) => `হ্যালো! আমি Mempa বলছি। ${b}${p ? `, পাতা ${p}` : ''} অপেক্ষা করছে। ${m} মিনিট পড়বেন?`],
  gu: ['Gujarati', (b, p, m) => `હેલો! હું Mempa છું. ${b}${p ? `, પેજ ${p}` : ''} રાહ જોઈ રહ્યું છે. ${m} મિનિટ વાંચીએ?`],
  kn: ['Kannada', (b, p, m) => `ಹಲೋ! ನಾನು Mempa. ${b}${p ? `, ಪುಟ ${p}` : ''} ಕಾಯುತ್ತಿದೆ. ${m} ನಿಮಿಷ ಓದೋಣವೇ?`],
  ml: ['Malayalam', (b, p, m) => `ഹലോ! ഞാൻ Mempa ആണ്. ${b}${p ? `, പേജ് ${p}` : ''} കാത്തിരിക്കുന്നു. ${m} മിനിറ്റ് വായിച്ചാലോ?`],
  mr: ['Marathi', (b, p, m) => `हॅलो! मी Mempa बोलतेय. ${b}${p ? `, पेज ${p}` : ''} वाट पाहतंय. ${m} मिनिटं वाचायचं का?`],
  od: ['Odia', (b, p, m) => `ନମସ୍କାର! ମୁଁ Mempa। ${b}${p ? `, ପୃଷ୍ଠା ${p}` : ''} ଅପେକ୍ଷା କରିଛି। ${m} ମିନିଟ୍ ପଢ଼ିବା କି?`],
  pa: ['Punjabi', (b, p, m) => `ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ! ਮੈਂ Mempa ਹਾਂ। ${b}${p ? `, ਪੇਜ ${p}` : ''} ਉਡੀਕ ਕਰ ਰਿਹਾ ਹੈ। ${m} ਮਿੰਟ ਪੜ੍ਹੀਏ?`],
  ta: ['Tamil', (b, p, m) => `வணக்கம்! நான் Mempa. ${b}${p ? `, பக்கம் ${p}` : ''} காத்திருக்கிறது. ${m} நிமிஷம் படிக்கலாமா?`],
  te: ['Telugu', (b, p, m) => `హలో! నేను Mempa ని. ${b}${p ? `, పేజీ ${p}` : ''} వెయిట్ చేస్తోంది. ${m} నిమిషాలు చదువుదామా?`],
};

export function cleanDetails(body) {
  const lang = body.lang === 'hinglish' ? 'hi' : body.lang;
  // A page from before several times existed sends one.
  const asked = Array.isArray(body.times) ? body.times : [body.time];
  const times = [...new Set(asked.filter((x) => typeof x === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(x)))].sort().slice(0, MAX_TIMES);
  let zone = 'Asia/Kolkata';
  try {
    new Intl.DateTimeFormat('en', { timeZone: String(body.zone || '') });
    zone = String(body.zone || zone);
  } catch {
    // Keep the default.
  }
  return {
    times: times.length ? times : null,
    zone,
    lang: LANGUAGES[lang] ? lang : 'en',
    book: String(body.book || '').replace(/[\r\n"{}<>]/g, ' ').trim().slice(0, 80) || 'your book',
    page: Math.min(9999, Math.max(0, Math.round(Number(body.page) || 0))),
    minutes: Math.min(90, Math.max(1, Math.round(Number(body.minutes) || 8))),
    bookId: /^[\w-]{1,120}$/.test(body.bookId || '') ? body.bookId : '',
    // When they last started reading today. An older page sends only the date.
    readOn: /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/.test(body.readOn || '') ? body.readOn : null,
    // Left alone when a page from before days off existed does not send any.
    ...(Array.isArray(body.daysOff) ? { daysOff: [...new Set(body.daysOff.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))] } : {}),
  };
}

export const openingLine = (d) => LANGUAGES[d.lang][1](d.book, d.page, d.minutes);

/** Automatic calls stay inside these hours, whatever was saved. */
const FIRST_MINUTE = 8 * 60;
const LAST_MINUTE = 21 * 60 + 30;
export const isCallableTime = (time) => {
  const [h, m] = String(time).split(':').map(Number);
  return h * 60 + m >= FIRST_MINUTE && h * 60 + m <= LAST_MINUTE;
};

export function localNow(zone, now = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(now)
      .map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, minute: Number(p.hour) * 60 + Number(p.minute) };
}

const isDayOff = (row, date, ahead = 0) => {
  const day = new Date(`${date}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + ahead);
  return (row.daysOff || []).includes(day.getUTCDay());
};

const minuteOf = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
/** "2026-12-29 13:00". Sorts by time, and is what readOn and calledOn hold. */
const stampOf = (local) => `${local.date} ${String(Math.floor(local.minute / 60)).padStart(2, '0')}:${String(local.minute % 60).padStart(2, '0')}`;
export const nowStamp = (zone, now = new Date()) => stampOf(localNow(zone, now));

/** The reading times still to come today. One reading counts for the time nearest to it, not for the whole day. */
function timesLeft(row, date) {
  if (row.lastReply === 'no' && row.lastAt && localNow(row.zone, new Date(row.lastAt)).date === date) return [];
  // A date without a time is from before several times existed, and stands for the whole day.
  if (row.calledOn === date || row.readOn === date) return [];
  let covered = '';
  if (row.readOn?.startsWith(date)) {
    const read = minuteOf(row.readOn.slice(11));
    covered = row.times.reduce((best, x) => (Math.abs(minuteOf(x) - read) < Math.abs(minuteOf(best) - read) ? x : best));
  }
  return row.times.filter((x) => isCallableTime(x) && x > covered && `${date} ${x}` > (row.calledOn || ''));
}

/** The checker runs every 15 minutes and can start late, so a call is due for a while after its time. */
const LATE_MINUTES = 35;
const dueTime = (row, local) =>
  timesLeft(row, local.date).filter((x) => local.minute >= minuteOf(x) && local.minute - minuteOf(x) < LATE_MINUTES).pop() || null;

export function dueCall(row, now = new Date()) {
  const local = localNow(row.zone, now);
  if (local.minute < FIRST_MINUTE || local.minute > LAST_MINUTE + LATE_MINUTES) return null;
  // Reading since that call keeps the promise it was about.
  const hasReadSince = row.readOn === local.date || Boolean(row.readOn && row.lastAt && row.readOn >= nowStamp(row.zone, new Date(row.lastAt)));
  if (row.nextCallAt && !hasReadSince) {
    const late = (now - new Date(row.nextCallAt)) / 60000;
    if (late >= 0 && late < LATE_MINUTES) return 'later';
  }
  if (row.daily === false || isDayOff(row, local.date)) return null;
  return dueTime(row, local) ? 'daily' : null;
}

/** What to note once a call is taken, so its time is not rung twice. */
function claimStamp(row, kind, now) {
  const local = localNow(row.zone, now);
  if (kind === 'daily') return `${local.date} ${dueTime(row, local)}`;
  // A promised call also stands in for a reading time that comes right after it.
  return stampOf({ date: local.date, minute: Math.min(1439, local.minute + 30) });
}

/** When to look at this person again: a result to read, a promised call, or the next daily one. */
export function nextWake(row, now = new Date()) {
  if (!row) return null;
  // Nothing else can happen until this call's result is in.
  if (row.lastStatus === 'ringing') return new Date(now.getTime() + 60000);
  const wakes = [];
  if (row.nextCallAt) wakes.push(new Date(row.nextCallAt).getTime());
  if (row.daily !== false) {
    const local = localNow(row.zone, now);
    const startOfMinute = Math.floor(now.getTime() / 60000) * 60000;
    for (let ahead = 0; ahead < 8; ahead += 1) {
      if (isDayOff(row, local.date, ahead)) continue;
      const times = ahead ? row.times.filter(isCallableTime) : timesLeft(row, local.date).filter((x) => local.minute - minuteOf(x) < LATE_MINUTES);
      if (!times.length) continue;
      wakes.push(startOfMinute + Math.max(0, minuteOf(times[0]) - local.minute + ahead * 1440) * 60000 + 1000);
      break;
    }
  }
  return wakes.length ? new Date(Math.min(...wakes)) : null;
}
export const wakeFor = (row, now = new Date()) => scheduleWake(row?.userId, nextWake(row, now), now);

// ---- Placing a call ----
const secret = () => env('AUTH_SESSION_SECRET') || env('SARVAM_CALLS_API_KEY') || 'mempa-local-dev';
/** Sarvam's docs describe no signature for results, so the address itself carries one. */
export const resultKey = (userId) => crypto.createHmac('sha256', secret()).update(`call-result:${userId}`).digest('hex').slice(0, 40);
export function isResultKey(userId, key) {
  const a = Buffer.from(resultKey(userId));
  const b = Buffer.from(String(key || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const counts = (globalThis.__mempaCallCounts ||= new Map());
const CALLS_PER_NUMBER = 6;
function takeCall(number) {
  const key = `${new Date().toISOString().slice(0, 10)}:${number}`;
  const used = counts.get(key) || 0;
  if (used >= CALLS_PER_NUMBER) return false;
  if (counts.size > 500) counts.clear();
  counts.set(key, used + 1);
  return true;
}

export async function placeCall({ userId, number, details }) {
  const line = openingLine(details);
  if (callMode() !== 'on') return { status: 'practice', line };
  if (!isAllowedNumber(number)) return { status: 'not_listed' };
  if (!takeCall(number)) return { status: 'too_many' };
  const site = env('MEMPA_SITE_URL').replace(/\/+$/, '');
  const url = `https://apps.sarvam.ai/api/outbounds/v1/orgs/${encodeURIComponent(env('SARVAM_CALLS_ORG'))}/workspaces/${encodeURIComponent(env('SARVAM_CALLS_WORKSPACE'))}/outbounds`;
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-Key': env('SARVAM_CALLS_API_KEY') },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        app_config: {
          app_id: env('SARVAM_CALLS_AGENT'),
          app_version: Number(env('SARVAM_CALLS_AGENT_VERSION')) || 1,
          connection_config: { connection_id: env('SARVAM_CALLS_CONNECTION'), agent_phone_number: env('SARVAM_CALLS_FROM') },
          agent_variables: { book: details.book, page: String(details.page || ''), minutes: String(details.minutes) },
          app_overrides: { initial_bot_message: sayRead(line), initial_language_name: LANGUAGES[details.lang][0] },
        },
        user_config: { user_phone_number: number },
        ...(site.startsWith('https://')
          ? { webhook_config: { url: `${site}/api/calls/result?u=${encodeURIComponent(userId)}&k=${resultKey(userId)}` } }
          : {}),
      }),
    });
    if (resp.ok) return { status: 'ringing', line, attempt: String((await resp.json().catch(() => ({}))).attempt_id || '') || null };
    console.error(`[phone call] Sarvam answered ${resp.status}: ${(await resp.text()).slice(0, 300)}`);
  } catch (err) {
    console.error('[phone call] could not reach Sarvam:', err instanceof Error ? err.message : err);
  }
  return { status: 'failed' };
}

/** Sarvam's docs do not list every status, so anything that sounds like nobody picked up counts as missed. */
function outcomeOf(status) {
  const said = String(status || '').toLowerCase();
  if (said === 'connected') return 'connected';
  if (said.includes('busy')) return 'busy';
  return /no.?answer|unanswer|declin|reject|cancel|timeout|not.?connected|missed/.test(said) ? 'no_answer' : 'failed';
}
/** Someone who did not pick up gets one more call, five minutes later. After that Mempa leaves them alone. */
const RETRY_MINUTES = 5;
const RETRIES = 1;
/** What came back after a call: what they said, and when to ring again if they asked for later. */
export function readResult({ status, variables }, tries = 0, now = new Date()) {
  const outcome = outcomeOf(status);
  const vars = variables || {};
  const said = String(vars.reply || '').toLowerCase();
  const reply = outcome === 'connected' && ['yes', 'later', 'no'].includes(said) ? said : null;
  const wait = Math.min(180, Math.max(10, Number(vars.later_minutes) || 30));
  const isMissed = outcome === 'no_answer' || outcome === 'busy';
  const again = reply === 'later' ? wait : isMissed && tries < RETRIES ? RETRY_MINUTES : null;
  return {
    lastStatus: outcome,
    lastReply: reply,
    nextCallAt: again ? new Date(now.getTime() + again * 60000).toISOString() : null,
    tries: isMissed && again ? tries + 1 : 0,
  };
}

/** Asks Sarvam how a call went. Null while it is still going on. */
async function lookUpCall(attempt) {
  const range = `start_datetime=${encodeURIComponent(new Date(Date.now() - 864e5).toISOString())}&end_datetime=${encodeURIComponent(new Date(Date.now() + 6e5).toISOString())}`;
  const filter = encodeURIComponent(JSON.stringify([{ field: 'attempt_id', operator: 'equals', value: attempt }]));
  const path = [env('SARVAM_CALLS_ORG'), env('SARVAM_CALLS_WORKSPACE'), env('SARVAM_CALLS_AGENT')].map(encodeURIComponent).join('/');
  const resp = await fetch(`https://apps.sarvam.ai/api/analytics/v1/${path}/attempts?${range}&filter_conditions=${filter}`, {
    headers: { 'X-API-Key': env('SARVAM_CALLS_API_KEY') },
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  const item = resp?.ok ? (await resp.json().catch(() => ({}))).items?.[0] : null;
  if (!item?.connectivity_status) return null;
  // The reply is worked out after the call ends, so a connected call without one is not finished yet.
  if (item.connectivity_status === 'connected' && !item.agent_variables?.reply) return null;
  return { status: item.connectivity_status, variables: item.agent_variables };
}

const RESULT_WAIT_MS = 6 * 60000;
/** Fills in how the last call went, if that is still unknown. */
export async function settleCall(store, row, now = new Date()) {
  if (row?.lastStatus !== 'ringing') return row;
  const found = row.lastAttempt ? await lookUpCall(row.lastAttempt) : null;
  if (!found && now - new Date(row.lastAt) < RESULT_WAIT_MS) return row;
  if (found && found.status !== 'connected') console.log(`[phone call] not connected: ${found.status}`);
  await store.save(row.userId, found ? readResult(found, row.tries, now) : { lastStatus: 'unknown', lastReply: null });
  const settled = await store.get(row.userId);
  await wakeFor(settled, now);
  return settled;
}

// ---- Who asked to be called ----
const practice = (globalThis.__mempaPracticeCalls ||= new Map());
const toRow = (r) => ({
  userId: r.user_id, number: r.phone, times: r.call_time.split(','), zone: r.time_zone, lang: r.lang, book: r.book, page: r.page, minutes: r.minutes,
  readOn: r.read_on, calledOn: r.called_on, nextCallAt: r.next_call_at, lastStatus: r.last_status, lastReply: r.last_reply, daily: r.daily, lastAttempt: r.last_attempt, lastAt: r.last_at, tries: r.tries, bookId: r.book_id, daysOff: typeof r.days_off === 'string' ? JSON.parse(r.days_off) : r.days_off || [], devices: typeof r.devices === 'string' ? JSON.parse(r.devices) : r.devices || [],
});

/** Practice never touches the database. Null means there is nowhere to save. */
export async function callStore() {
  if (callMode() !== 'on') {
    return {
      get: async (id) => practice.get(id) || null,
      save: async (id, row) => void practice.set(id, { ...practice.get(id), ...row, userId: id }),
      remove: async (id) => void practice.delete(id),
      all: async () => [...practice.values()],
      claim: async (row, kind, stamp) => {
        const now = practice.get(row.userId);
        if (!now || (kind === 'daily' ? (now.calledOn || '') >= stamp : now.nextCallAt !== row.nextCallAt)) return false;
        practice.set(row.userId, { ...now, calledOn: (now.calledOn || '') > stamp ? now.calledOn : stamp, nextCallAt: null });
        return true;
      },
    };
  }
  return sqlStore((await getMempaSqlClient()) || (await getLocalSql()));
}

/** call_time holds every reading time, as "08:00,13:00,21:00". */
export function sqlStore(sql) {
  if (!sql) return null;
  return {
    get: async (id) => {
      const rows = await sql`SELECT * FROM mempa.phone_calls WHERE user_id = ${id}`;
      return rows[0] ? toRow(rows[0]) : null;
    },
    save: async (id, r) => {
      const old = (await sql`SELECT * FROM mempa.phone_calls WHERE user_id = ${id}`)[0];
      const n = { ...(old ? toRow(old) : {}), ...r };
      await sql`
        INSERT INTO mempa.phone_calls (user_id, phone, call_time, time_zone, lang, book, page, minutes, daily, read_on, called_on, next_call_at, last_status, last_reply, last_attempt, last_at, tries, book_id, devices, days_off)
        VALUES (${id}, ${n.number}, ${n.times.join(',')}, ${n.zone}, ${n.lang}, ${n.book}, ${n.page}, ${n.minutes}, ${n.daily !== false}, ${n.readOn || null}, ${n.calledOn || null}, ${n.nextCallAt || null}, ${n.lastStatus || null}, ${n.lastReply || null}, ${n.lastAttempt || null}, ${n.lastAt || null}, ${n.tries || 0}, ${n.bookId || ''}, ${JSON.stringify(n.devices || [])}::jsonb, ${JSON.stringify(n.daysOff || [])}::jsonb)
        ON CONFLICT (user_id) DO UPDATE SET phone = EXCLUDED.phone, call_time = EXCLUDED.call_time, time_zone = EXCLUDED.time_zone, lang = EXCLUDED.lang,
          book = EXCLUDED.book, page = EXCLUDED.page, minutes = EXCLUDED.minutes, daily = EXCLUDED.daily, read_on = EXCLUDED.read_on, called_on = EXCLUDED.called_on,
          next_call_at = EXCLUDED.next_call_at, last_status = EXCLUDED.last_status, last_reply = EXCLUDED.last_reply, last_attempt = EXCLUDED.last_attempt,
          last_at = EXCLUDED.last_at, tries = EXCLUDED.tries, book_id = EXCLUDED.book_id, devices = EXCLUDED.devices, days_off = EXCLUDED.days_off, updated_at = NOW()`;
    },
    remove: async (id) => void (await sql`DELETE FROM mempa.phone_calls WHERE user_id = ${id}`),
    all: async () => (await sql`SELECT * FROM mempa.phone_calls LIMIT 500`).map(toRow),
    // Only one runner can take a call, even if two overlap.
    claim: async (row, kind, stamp) => {
      const rows =
        kind === 'daily'
          ? await sql`UPDATE mempa.phone_calls SET called_on = ${stamp}, next_call_at = NULL WHERE user_id = ${row.userId} AND COALESCE(called_on, '') COLLATE "C" < ${stamp} RETURNING user_id`
          : await sql`UPDATE mempa.phone_calls SET next_call_at = NULL, called_on = GREATEST(COALESCE(called_on, '') COLLATE "C", ${stamp}) WHERE user_id = ${row.userId} AND next_call_at IS NOT NULL RETURNING user_id`;
      return rows.length > 0;
    },
  };
}

const ALERTS = {
  en: ['Your page is ready', 'Tap to start reading'],
  hinglish: ['Aapka page ready hai', 'Tap karo aur padhna shuru'],
  hi: ['आपका पेज तैयार है', 'Tap करें और पढ़ना शुरू करें'],
  bn: ['আপনার পাতা তৈরি', 'ট্যাপ করে পড়া শুরু করুন'],
  gu: ['તમારું પેજ તૈયાર છે', 'ટૅપ કરો અને વાંચવાનું શરૂ કરો'],
  kn: ['ನಿಮ್ಮ ಪುಟ ಸಿದ್ಧವಾಗಿದೆ', 'ಟ್ಯಾಪ್ ಮಾಡಿ ಓದಲು ಶುರು ಮಾಡಿ'],
  ml: ['നിങ്ങളുടെ പേജ് തയ്യാറാണ്', 'ടാപ്പ് ചെയ്ത് വായന തുടങ്ങൂ'],
  mr: ['तुमचं पान तयार आहे', 'टॅप करा आणि वाचायला सुरुवात करा'],
  od: ['ଆପଣଙ୍କ ପୃଷ୍ଠା ପ୍ରସ୍ତୁତ', 'ଟ୍ୟାପ୍ କରି ପଢ଼ିବା ଆରମ୍ଭ କରନ୍ତୁ'],
  pa: ['ਤੁਹਾਡਾ ਪੰਨਾ ਤਿਆਰ ਹੈ', 'ਟੈਪ ਕਰੋ ਅਤੇ ਪੜ੍ਹਨਾ ਸ਼ੁਰੂ ਕਰੋ'],
  ta: ['உங்க பக்கம் தயார்', 'தட்டி படிக்க ஆரம்பிங்க'],
  te: ['మీ పేజీ సిద్ధంగా ఉంది', 'ట్యాప్ చేసి చదవడం మొదలుపెట్టండి'],
};
export function pageAlert({ lang, book, page }) {
  const [title, tap] = ALERTS[lang] || ALERTS.en;
  return { title, body: `${book}${page ? ` · ${page}` : ''}\n${tap}` };
}

/** Rings one person and remembers which call it was, so the answer can be read afterwards. */
export async function ringPerson(store, row, now = new Date()) {
  const isReal = callMode() === 'on';
  if (isReal && !(await takeMonthlyCall(row.userId))) {
    console.log('[phone call] no calls left this month');
    return { status: 'month_used' };
  }
  const call = await placeCall({ userId: row.userId, number: row.number, details: row });
  // Only a call that really rang counts.
  if (isReal && call.status !== 'ringing') await giveCallBack(row.userId);
  if (call.status !== 'practice') {
    await store.save(row.userId, { lastStatus: call.status, lastReply: null, lastAttempt: call.attempt || null, lastAt: now.toISOString() });
  }
  // Sent while it rings, so the page is already waiting when they hang up.
  if (call.status === 'ringing' && row.devices?.length) {
    const reached = await sendToDevices(row.devices, { ...pageAlert(row), bookId: row.bookId });
    if (reached.length !== row.devices.length) await store.save(row.userId, { devices: reached });
  }
  return call;
}

const ONE_OFF_KEPT_MS = 864e5;
export async function placeDueCalls(now = new Date(), store = undefined) {
  const from = store === undefined ? await callStore() : store;
  if (!from) return [];
  const done = [];
  for (const saved of await from.all()) {
    const placed = await placeCallFor(from, saved, now);
    if (placed) done.push(placed);
  }
  return done;
}

/** One person: reads how the last call went, rings if one is due, then sets the next exact time. */
export async function placeCallFor(from, saved, now = new Date()) {
  const placed = await ringIfDue(from, saved, now);
  await wakeFor(await from.get(saved.userId), now);
  return placed;
}

async function ringIfDue(from, saved, now) {
  const row = await settleCall(from, saved, now);
  if (!row) return null;
  // The computer was asleep when this one was due.
  if (row.nextCallAt && now - new Date(row.nextCallAt) > LATE_MINUTES * 60000) {
    row.nextCallAt = null;
    await from.save(row.userId, { nextCallAt: null });
  }
  // Someone who wanted a single call has not agreed to have their number kept.
  if (row.daily === false && !row.nextCallAt && now - new Date(row.lastAt || 0) > ONE_OFF_KEPT_MS) {
    await from.remove(row.userId);
    return null;
  }
  // Their last call is still going, or its answer is on the way. Ringing now would lose it.
  if (row.lastStatus === 'ringing') return null;
  const kind = dueCall(row, now);
  if (!kind || !(await from.claim(row, kind, claimStamp(row, kind, now)))) return null;
  // A new day starts fresh. A second call after a missed one does not.
  if (kind === 'daily') await from.save(row.userId, { tries: 0 });
  const { status } = await ringPerson(from, row, now);
  return { kind, status };
}

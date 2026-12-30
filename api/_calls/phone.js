import { getVerifiedSession } from '../_lib/authSession.js';
import { planAllows, planOf } from '../_lib/plans.js';
import { cleanDevice, publicPushKey } from '../_lib/push.js';
import { readJsonBody } from '../_lib/sarvamClient.js';
import { callMode, callStore, cleanDetails, cleanNumber, isAllowedNumber, isCallableTime, nowStamp, placeCall, ringPerson, settleCall, wakeFor } from '../_lib/phoneCalls.js';

const describe = (row) =>
  row && {
    ending: row.number.slice(-4),
    times: row.times,
    // For a page opened before several times existed
    time: row.times[0],
    daily: row.daily !== false,
    book: row.book || '',
    bookId: row.bookId || '',
    lastStatus: row.lastStatus || null,
    lastReply: row.lastReply || null,
    lastAt: row.lastAt ? new Date(row.lastAt).toISOString() : null,
    nextCallAt: row.nextCallAt ? new Date(row.nextCallAt).toISOString() : null,
  };

/** GET: is a call set up, and how did the last one go? POST: ring now, save the daily call, or update today's page. DELETE: stop and forget the number. */
export default async function handler(req, res) {
  const session = getVerifiedSession(req);
  if (!session) return res.status(401).json({ error: 'Please sign in first.' });
  const mode = callMode();
  if (mode === 'off') return res.status(200).json({ mode, canSave: false, saved: null });

  // Everyone on the live demo shares one account, so a number saved there would be seen by the next visitor.
  const canSave = session.provider !== 'demo' || !process.env.VERCEL;
  const userId = String(session.sub);
  try {
    const store = canSave ? await callStore() : null;
    const status = async (extra = {}) =>
      res.status(200).json({ mode, canSave: Boolean(store), saved: store ? describe(await settleCall(store, await store.get(userId))) : null, pushKey: store ? await publicPushKey() : null, ...extra });
    if (req.method === 'GET') {
      const isOffered = planAllows(planOf(session), 'pro') || (store && (await store.get(userId)));
      return isOffered ? await status() : res.status(200).json({ mode: 'off', canSave: false, saved: null });
    }
    if (req.method === 'DELETE') {
      if (store) await store.remove(userId);
      return await status();
    }
    // Phone calls are part of Pro. Someone who already has them can still see and stop them.
    if (!planAllows(planOf(session), 'pro') && readJsonBody(req).action !== 'update') return res.status(403).json({ error: 'pro' });
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

    const body = readJsonBody(req);
    const details = cleanDetails(body);
    const row = store ? await store.get(userId) : null;
    if (body.action === 'update') {
      if (row) {
        // An older page knows only one of the times, and must not drop the others.
        const times = !details.times || (!Array.isArray(body.times) && row.times.includes(details.times[0])) ? row.times : details.times;
        const isNew = times.join() !== row.times.join();
        // A time that has already passed today starts tomorrow, instead of ringing the moment it is saved.
        await store.save(userId, { ...details, times, ...(isNew ? { calledOn: nowStamp(details.zone) } : {}) });
        if (isNew) await wakeFor(await store.get(userId));
      }
      return await status();
    }

    if (body.action === 'device') {
      const device = cleanDevice(body.device);
      if (!device || !row) return res.status(400).json({ error: 'device' });
      await store.save(userId, { devices: [device, ...(row.devices || []).filter((d) => d.endpoint !== device.endpoint)].slice(0, 4) });
      return await status();
    }

    // Someone already set up does not have to type the number again.
    const number = body.phone ? cleanNumber(body.phone) : row?.number;
    if (!number) return res.status(400).json({ error: 'number' });
    if (!row && body.agreed !== true) return res.status(400).json({ error: 'agree' });
    if (mode === 'on' && !isAllowedNumber(number)) return res.status(403).json({ error: 'not_listed' });
    if (body.action === 'now') {
      if (!store) return await status({ call: await placeCall({ userId, number, details }) });
      if (row?.lastStatus === 'ringing' && (await settleCall(store, row))?.lastStatus === 'ringing') return await status();
      await store.save(userId, { ...details, times: details.times || row?.times || ['21:00'], number, daily: row ? row.daily !== false : false, nextCallAt: null, tries: 0 });
      const call = await ringPerson(store, await store.get(userId));
      await wakeFor(await store.get(userId));
      return await status({ call });
    }
    if (body.action === 'save') {
      if (!store) return res.status(403).json({ error: 'account' });
      if (!details.times?.every(isCallableTime)) return res.status(400).json({ error: 'time' });
      await store.save(userId, { ...details, number, daily: true, calledOn: nowStamp(details.zone) });
      await wakeFor(await store.get(userId));
      return await status();
    }
    return res.status(400).json({ error: 'Unknown action.' });
  } catch (err) {
    console.error('[phone call]', err instanceof Error ? err.message : err);
    return res.status(500).json({ error: 'failed' });
  }
}

import crypto from 'node:crypto';

/** A delayed message wakes Mempa at the minute a call is due. The 15-minute schedule stays as a safety net. */
const TOPIC = 'mempa-calls';
const MAX_DELAY_SECONDS = 6 * 86400;

export async function scheduleWake(userId, at, now = new Date()) {
  if (!process.env.VERCEL || !at) return;
  const delaySeconds = Math.min(MAX_DELAY_SECONDS, Math.max(1, Math.ceil((at - now) / 1000)));
  try {
    const { send } = await import('@vercel/queue');
    await send(
      TOPIC,
      { userId },
      {
        delaySeconds,
        retentionSeconds: delaySeconds + 3600,
        // The same person and minute is one message, however many requests ask for it.
        idempotencyKey: crypto.createHash('sha256').update(`${userId}:${Math.ceil(at / 60000)}`).digest('hex').slice(0, 40),
      },
    );
  } catch (err) {
    console.error('[phone call] could not set the exact time:', err instanceof Error ? err.message : err);
  }
}

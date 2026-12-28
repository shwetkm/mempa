import { handleCallback } from '@vercel/queue';
import { callStore, placeCallFor } from '../_lib/phoneCalls.js';

/** Runs at the minute someone's call is due. Private: only the queue in vercel.json can reach it. */
export const POST = handleCallback(
  async (message) => {
    const store = await callStore();
    const row = store && message?.userId ? await store.get(String(message.userId)) : null;
    if (!row) return;
    const done = await placeCallFor(store, row);
    if (done) console.log(`[phone call] ${done.kind}:${done.status}`);
  },
  // A call that rings long after its time is worse than none; the schedule picks up what this misses.
  { retry: (_error, { deliveryCount }) => (deliveryCount > 3 ? { acknowledge: true } : { afterSeconds: 20 }) },
);

import { handleSchedule } from '@vercel/schedules';
import { placeDueCalls } from '../_lib/phoneCalls.js';

/** Runs every 15 minutes on the live site. It has no public address: see "schedules" in vercel.json. */
export const POST = handleSchedule(async () => {
  const done = await placeDueCalls();
  if (done.length) console.log(`[phone call] ${done.map((c) => `${c.kind}:${c.status}`).join(', ')}`);
});

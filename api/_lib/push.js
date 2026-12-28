import fs from 'node:fs';
import path from 'node:path';

/** Tells the device that holds the book that its page is ready, while the phone rings. */
const env = (name) => (process.env[name] || '').trim();

/** On one computer the keys are made once and kept beside the local database. The live site has its own. */
async function pushKeys() {
  if (env('MEMPA_PUSH_PUBLIC_KEY') && env('MEMPA_PUSH_PRIVATE_KEY')) {
    return { publicKey: env('MEMPA_PUSH_PUBLIC_KEY'), privateKey: env('MEMPA_PUSH_PRIVATE_KEY') };
  }
  if (process.env.VERCEL) return null;
  const file = path.resolve('.data/push-keys.json');
  if (!fs.existsSync(file)) {
    const webpush = await import('web-push');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(webpush.generateVAPIDKeys()), { mode: 0o600 });
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
/** Calls matter more than notifications, so a problem here never stops them. */
export const publicPushKey = () =>
  pushKeys()
    .then((keys) => keys?.publicKey || null)
    .catch((err) => {
      console.error('[phone call] notification keys:', err?.message);
      return null;
    });

/** The address comes from a browser, so only real push services are accepted. */
const HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];
export function cleanDevice(sub) {
  try {
    const url = new URL(sub.endpoint);
    if (url.protocol !== 'https:' || !HOSTS.some((h) => h.test(url.hostname)) || sub.endpoint.length > 1000) return null;
    const { p256dh, auth } = sub.keys;
    if (![p256dh, auth].every((k) => typeof k === 'string' && /^[\w-]{10,200}=*$/.test(k))) return null;
    return { endpoint: sub.endpoint, keys: { p256dh, auth } };
  } catch {
    return null;
  }
}

/** Returns the devices that can still be reached. */
export async function sendToDevices(devices, message) {
  const keys = devices.length ? await pushKeys().catch(() => null) : null;
  if (!keys) return devices;
  const webpush = await import('web-push');
  const site = env('MEMPA_SITE_URL');
  const vapidDetails = { subject: site.startsWith('https://') ? site : 'https://localhost', ...keys };
  const reached = await Promise.all(
    devices.map((d) =>
      webpush
        .sendNotification(d, JSON.stringify(message), { vapidDetails, TTL: 1800, urgency: 'high', timeout: 8000 })
        .then(() => true)
        .catch((err) => {
          console.error('[phone call] notification not sent:', err?.statusCode || err?.message);
          return err?.statusCode !== 404 && err?.statusCode !== 410;
        }),
    ),
  );
  return devices.filter((_, i) => reached[i]);
}

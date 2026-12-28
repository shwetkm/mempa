/** The notification that brings someone from a phone call back to their page, on the device that has the book. */
export type AlertState = 'on' | 'ask' | 'blocked' | 'home-screen' | 'none';

const isIPhone = () => /iPhone|iPad/.test(navigator.userAgent);

export async function pageAlertState(): Promise<AlertState> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    // Apple allows these only once Mempa is on the home screen.
    return isIPhone() ? 'home-screen' : 'none';
  }
  if (Notification.permission === 'denied') return 'blocked';
  if (Notification.permission !== 'granted') return 'ask';
  const reg = await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL);
  return (await reg?.pushManager.getSubscription()) ? 'on' : 'ask';
}

/** `serviceWorker.ready` never settles on mempa.online/, because the app's files live under /readloop/. */
function whenActive(reg: ServiceWorkerRegistration): Promise<void> {
  const worker = reg.installing || reg.waiting;
  if (reg.active || !worker) return Promise.resolve();
  return new Promise((resolve) => {
    worker.addEventListener('statechange', () => {
      if (worker.state === 'activated') resolve();
    });
  });
}

/** Must follow a tap, or the browser will not show its question. */
export async function turnOnPageAlert(publicKey: string): Promise<PushSubscriptionJSON | null> {
  if ((await pageAlertState()) === 'home-screen' || !('Notification' in window)) return null;
  if (Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted') return null;
  const reg = await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}mempa-sw.js`);
  await whenActive(reg);
  const key = Uint8Array.from(atob(publicKey.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const old = await reg.pushManager.getSubscription();
  const oldKey = old?.options.applicationServerKey;
  // A subscription made with other keys would silently never arrive.
  if (old && oldKey && String(new Uint8Array(oldKey)) !== String(key)) await old.unsubscribe();
  return (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })).toJSON();
}

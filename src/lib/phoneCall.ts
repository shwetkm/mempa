/** A real phone call at reading time. The server decides whether calls are on, practice, or off. */
export type PhoneStatus = {
  mode: 'on' | 'practice' | 'off';
  canSave: boolean;
  saved: {
    ending: string;
    times: string[];
    daily: boolean;
    /** What the call was about */
    book?: string;
    bookId?: string;
    lastStatus: string | null;
    lastReply: string | null;
    lastAt: string | null;
    nextCallAt: string | null;
  } | null;
  /** For the notification that opens their page */
  pushKey?: string | null;
  call?: { status: 'practice' | 'ringing' | 'failed' | 'not_listed' | 'too_many' | 'month_used'; line?: string };
};
export type PhoneDetails = { times: string[]; lang: string; book: string; bookId: string; page: number; minutes: number; /** When they last started reading today: "2026-12-29 08:05" */ readOn: string | null; daysOff: number[] };
export type PhoneError = 'number' | 'agree' | 'not_listed' | 'account' | 'time' | 'failed';

async function send(method: 'GET' | 'POST' | 'DELETE', body?: object): Promise<PhoneStatus> {
  const resp = await fetch('/api/calls/phone', {
    method,
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data.error || 'failed');
  return data;
}

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
export const getPhoneStatus = () => send('GET');
export const ringPhoneNow = (phone: string, details: PhoneDetails) => send('POST', { ...details, zone: zone(), phone, agreed: true, action: 'now' });
export const savePhoneCall = (phone: string, details: PhoneDetails) => send('POST', { ...details, zone: zone(), phone, agreed: true, action: 'save' });
export const addPhoneDevice = (device: PushSubscriptionJSON) => send('POST', { action: 'device', device });
export const stopPhoneCall = () => send('DELETE');

/** Keeps the call about the right book and page, and stops it on days already read. */
export const updatePhoneCall = (details: PhoneDetails) => send('POST', { ...details, zone: zone(), action: 'update' });

const DECLINED_KEY = 'mempa_no_phone_calls_v1';
/** Calls are offered first. Someone who said no is not asked again. */
export const hasDeclinedCalls = () => {
  try {
    return window.localStorage.getItem(DECLINED_KEY) === '1';
  } catch {
    return false;
  }
};
export const setDeclinedCalls = (isDeclined: boolean) => {
  try {
    if (isDeclined) window.localStorage.setItem(DECLINED_KEY, '1');
    else window.localStorage.removeItem(DECLINED_KEY);
  } catch {
    // Private mode: they are simply offered it again.
  }
};

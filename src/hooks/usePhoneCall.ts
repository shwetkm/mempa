import { useRegion } from '../lib/region';
import { useCallback, useEffect, useRef, useState } from 'react';
import { minuteOf } from '../lib/callTimes';
import { pageAlertState, turnOnPageAlert, type AlertState } from '../lib/pageAlert';
import { addPhoneDevice, getPhoneStatus, ringPhoneNow, savePhoneCall, stopPhoneCall, updatePhoneCall, type PhoneDetails, type PhoneError, type PhoneStatus } from '../lib/phoneCall';

const HANDLED_KEY = 'mempa_phone_answer_v1';
/** An answer older than this belongs to an earlier moment, so it should not open a book by surprise. */
const FRESH_MS = 10 * 60_000;

const minutesNow = () => new Date().getHours() * 60 + new Date().getMinutes();

/** The phone call and this screen are one conversation: a "yes" on the phone opens the book here. */
export function usePhoneCall({ isSignedIn, isOn, details, onYes }: { isSignedIn: boolean; isOn: boolean; details: PhoneDetails; onYes: () => void }) {
  const [found, setStatus] = useState<PhoneStatus | null>(null);
  // Mempa cannot ring US numbers yet. Calls someone already set up can still be seen and stopped.
  const status = useRegion() === 'us' && found && !found.saved ? { ...found, mode: 'off' as const, canSave: false } : found;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<PhoneError | ''>('');
  const saved = status?.saved || null;
  const onYesRef = useRef(onYes);
  onYesRef.current = onYes;

  useEffect(() => {
    if (!isSignedIn) return;
    let isGone = false;
    getPhoneStatus()
      .then((next) => !isGone && setStatus(next))
      .catch(() => {});
    return () => {
      isGone = true;
    };
  }, [isSignedIn]);

  // Watch closely while the phone rings, now and then around a booked call, and not at all otherwise.
  const isRinging = saved?.lastStatus === 'ringing';
  const hasCall = Boolean(saved);
  const callTimes = saved?.daily ? saved.times.join() : '';
  const nextCallAt = saved?.nextCallAt || '';
  useEffect(() => {
    if (!hasCall) return;
    let isGone = false;
    const isNear = () => {
      const isAfterCall = callTimes.split(',').some((x) => x && minutesNow() >= minuteOf(x) && minutesNow() - minuteOf(x) < 40);
      return isRinging || isAfterCall || (Boolean(nextCallAt) && Date.now() >= new Date(nextCallAt).getTime());
    };
    const timer = window.setInterval(
      () => {
        if (!isNear()) return;
        getPhoneStatus()
          .then((next) => !isGone && setStatus(next))
          .catch(() => {});
      },
      isRinging ? 3000 : 5000,
    );
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type !== 'mempa-phone-ringing') return;
      getPhoneStatus()
        .then((next) => !isGone && setStatus(next))
        .catch(() => {});
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => {
      isGone = true;
      window.clearInterval(timer);
      navigator.serviceWorker?.removeEventListener('message', onMessage);
    };
  }, [hasCall, isRinging, callTimes, nextCallAt]);

  // The notification can also be blocked or removed in browser settings, so look again on each visit.
  const [pageAlert, setPageAlert] = useState<AlertState>('none');
  const [alertFailed, setAlertFailed] = useState(false);
  useEffect(() => {
    if (hasCall) void pageAlertState().then(setPageAlert).catch(() => {});
  }, [hasCall]);

  // The answer reaches us half a minute after they hang up, so the page is offered as soon as the phone rings.
  const [dismissedAt, setDismissedAt] = useState<string | null>(null);
  const ringingAt = isRinging && saved?.lastAt !== dismissedAt ? saved?.lastAt || null : null;

  const answeredAt = saved?.lastReply === 'yes' ? saved.lastAt : null;
  useEffect(() => {
    if (!answeredAt || Date.now() - new Date(answeredAt).getTime() > FRESH_MS) return;
    if (window.localStorage.getItem(HANDLED_KEY) === answeredAt) return;
    window.localStorage.setItem(HANDLED_KEY, answeredAt);
    // They have already started, or closed the page themselves.
    if (dismissedAt !== answeredAt) onYesRef.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answeredAt]);

  // Keep the next call about the right book and page, and quiet on days already read.
  const key = JSON.stringify(details);
  useEffect(() => {
    if (!hasCall) return;
    // Wait for page turns to settle.
    const timer = window.setTimeout(() => {
      const next = JSON.parse(key) as PhoneDetails;
      if (!next.book) return;
      (callTimes && !isOn ? stopPhoneCall() : updatePhoneCall(next)).then(setStatus).catch(() => {});
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [key, isOn, hasCall, callTimes]);

  const run = useCallback(async (work: () => Promise<PhoneStatus>) => {
    setBusy(true);
    setError('');
    try {
      setStatus(await work());
      return true;
    } catch (err) {
      setError((err instanceof Error ? err.message : 'failed') as PhoneError);
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  return {
    status,
    busy,
    error,
    details,
    hasDaily: status?.mode === 'on' && Boolean(saved?.daily),
    ringNow: (phone: string) => run(() => ringPhoneNow(phone, details)),
    saveDaily: (phone: string, times = details.times) => run(() => savePhoneCall(phone, { ...details, times })),
    isRinging: Boolean(ringingAt),
    dismissRing: () => setDismissedAt(ringingAt),
    pageAlert,
    alertFailed,
    keepPageReady: async () => {
      if (!status?.pushKey) return;
      // The first time in a browser, this can take several seconds.
      setBusy(true);
      const device = await turnOnPageAlert(status.pushKey).catch(() => null);
      setBusy(false);
      const isAdded = Boolean(device) && (await run(() => addPhoneDevice(device!)));
      const now = await pageAlertState();
      setAlertFailed(!isAdded && now !== 'blocked');
      setPageAlert(isAdded || now !== 'on' ? now : 'ask');
    },
    stop: () => run(stopPhoneCall),
  };
}
export type PhoneCallControl = ReturnType<typeof usePhoneCall>;

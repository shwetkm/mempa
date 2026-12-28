import { useEffect, useRef, useState } from 'react';
import { createLooker, FocusWatch, type FocusState, type Looker } from '../lib/focusWatch';

export type CameraStatus = 'off' | 'loading' | 'on' | 'blocked' | 'failed';
const LOOK_EVERY_MS = 1000;
/** Closer looks while something seems off, so the answer comes on time */
const LOOK_AGAIN_MS = 500;
const TOUCH_MEMORY_MS = 3000;
const TOUCHES = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchmove'] as const;

/** The camera runs only while `isWanted`, and its light goes off the moment that ends. */
export function useFocusCamera(
  isWanted: boolean,
  isPaper: boolean,
  onLost: (params: { nudge: boolean; lostSeconds: number; focus: FocusState }) => void,
) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<CameraStatus>('off');
  const [focus, setFocus] = useState<FocusState>('here');
  const [isSettled, setIsSettled] = useState(false);
  const onLostRef = useRef(onLost);
  onLostRef.current = onLost;
  const isPaperRef = useRef(isPaper);
  isPaperRef.current = isPaper;
  // One watch per call, so leaving and returning does not reset how often it may nudge.
  const watchRef = useRef<FocusWatch | null>(null);

  useEffect(() => {
    if (!isWanted) return;
    let isLive = true;
    let stream: MediaStream | null = null;
    let looker: Looker | null = null;
    let timer = 0;
    let touchedAt = 0;
    const onTouch = () => {
      touchedAt = Date.now();
    };
    TOUCHES.forEach((e) => window.addEventListener(e, onTouch, { passive: true }));
    setStatus('loading');
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 320, height: 240, frameRate: 10, facingMode: 'user' },
        });
      } catch {
        if (isLive) setStatus('blocked');
        return;
      }
      try {
        const video = videoRef.current;
        if (!isLive || !video) throw new Error('closed');
        video.srcObject = stream;
        await video.play();
        looker = await createLooker();
        if (!isLive) throw new Error('closed');
        setStatus('on');
        const watch = (watchRef.current ??= new FocusWatch());
        const look = () => {
          if (!isLive || !looker) return;
          if (video.readyState >= 2) {
            const now = Date.now();
            const { dataset } = document.documentElement;
            const needsNoEyes = dataset.mempaTalking !== undefined || dataset.mempaListening !== undefined;
            // Once drifted, keep looking: Mempa's own words asking them back are talk too.
            if (needsNoEyes && watch.state === 'here') watch.rest();
            else {
              const { changed, nudge, lostMs } = watch.update(looker.look(video, performance.now()), now, {
                isPaper: isPaperRef.current,
                isTouching: now - touchedAt < TOUCH_MEMORY_MS,
              });
              setIsSettled(watch.isSettled);
              if (changed) {
                setFocus(watch.state);
                if (watch.state !== 'here') onLostRef.current({ nudge, lostSeconds: lostMs / 1000, focus: watch.state });
              }
            }
          }
          timer = window.setTimeout(look, watch.isUnsure ? LOOK_AGAIN_MS : LOOK_EVERY_MS);
        };
        look();
      } catch {
        stream.getTracks().forEach((track) => track.stop());
        looker?.close();
        looker = null;
        if (isLive) setStatus('failed');
      }
    })();
    return () => {
      isLive = false;
      window.clearTimeout(timer);
      TOUCHES.forEach((e) => window.removeEventListener(e, onTouch));
      stream?.getTracks().forEach((track) => track.stop());
      looker?.close();
      setStatus('off');
      setFocus('here');
      setIsSettled(false);
    };
  }, [isWanted]);

  return { videoRef, status, focus, isSettled };
}

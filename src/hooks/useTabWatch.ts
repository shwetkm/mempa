import { useEffect, useRef, useState } from 'react';
import { MAX_NUDGES, NUDGE_GAP_MS } from '../lib/focusWatch';

const isListeningToBook = () => document.documentElement.dataset.mempaListening !== undefined;

/**
 * True while another window is in use, even if this page can still be seen beside it.
 * Pointing at, scrolling or touching this page counts as being back, without a click.
 */
export function useOtherWindow(): boolean {
  const [isElsewhere, setIsElsewhere] = useState(false);
  useEffect(() => {
    let timer = 0;
    // A moment later, because focus moving into a frame on this page looks the same at first.
    const check = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIsElsewhere(!document.hasFocus() && !isListeningToBook()), 50);
    };
    const back = () => {
      window.clearTimeout(timer);
      setIsElsewhere(false);
    };
    const root = document.documentElement;
    const signs = ['focus', 'pointermove', 'pointerdown', 'wheel', 'keydown'] as const;
    window.addEventListener('blur', check);
    root.addEventListener('pointerleave', check);
    signs.forEach((e) => window.addEventListener(e, back, { passive: true }));
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('blur', check);
      root.removeEventListener('pointerleave', check);
      signs.forEach((e) => window.removeEventListener(e, back));
    };
  }, []);
  return isElsewhere;
}

/** Long enough to look up a word or answer a quick message */
const PATIENCE_MS = 10_000;

/**
 * Notices when the reader goes to another tab, window or app in the middle of reading. Needs no camera.
 * The timer stops by itself at once; this marks the tab, then asks them back.
 */
export function useTabWatch(isGone: boolean, tabTitle: string, onGone: () => void) {
  const onGoneRef = useRef(onGone);
  onGoneRef.current = onGone;
  const nudgesRef = useRef({ count: 0, last: -Infinity });

  useEffect(() => {
    // Listening to the book aloud needs no eyes on the page.
    if (!isGone || isListeningToBook()) return;
    const title = document.title;
    document.title = tabTitle;
    const timer = window.setTimeout(() => {
      const nudges = nudgesRef.current;
      const now = Date.now();
      // A sleeping phone runs this late, when they may already be back.
      if ((document.visibilityState === 'visible' && document.hasFocus()) || nudges.count >= MAX_NUDGES || now - nudges.last < NUDGE_GAP_MS) return;
      nudgesRef.current = { count: nudges.count + 1, last: now };
      onGoneRef.current();
    }, PATIENCE_MS);
    return () => {
      window.clearTimeout(timer);
      document.title = title;
    };
  }, [isGone, tabTitle]);
}

/** What a visitor told Mempa on the homepage call, carried into the app so they never say it twice. */
export type LandingWish = { book: string | null; time: string | null };

const KEY = 'mempa_landing_wish_v1';

export function saveWish(wish: LandingWish) {
  if (!wish.book && !wish.time) return;
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(wish));
  } catch {
    // Private mode: the app simply asks again.
  }
}

/** Reads it once. */
export function takeWish(): LandingWish | null {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    window.sessionStorage.removeItem(KEY);
    return raw ? (JSON.parse(raw) as LandingWish) : null;
  } catch {
    return null;
  }
}

const plain = (s: string) => s.normalize('NFC').toLowerCase().split(/[:(·|]/)[0].replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
export const isSameTitle = (a: string, b: string) => plain(a) !== '' && plain(a) === plain(b);

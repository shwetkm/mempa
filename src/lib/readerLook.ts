import type { FontSizeKey, ReaderTheme } from '../types/mempa';

export const TEXT_SIZES: FontSizeKey[] = ['S', 'M', 'L', 'XL'];
/** Words, not letters: told "L of S, M, L, XL", the assistant took L for the largest. */
const NAMED = { normal: 'M', smallest: 'S', biggest: 'XL' } as const;
export type TextSizeChange = FontSizeKey | 'bigger' | 'smaller';

export const describeLook = (size: FontSizeKey, theme: ReaderTheme, isFull: boolean) =>
  `text is ${{ S: 'the smallest', M: 'normal', L: 'one step bigger than normal', XL: 'the biggest' }[size]}. ${size === 'XL' ? 'It cannot go bigger' : 'It CAN go bigger'}. ${size === 'S' ? 'It cannot go smaller' : 'It CAN go smaller'}. Page colour is ${theme}. Full screen is ${isFull ? 'on' : 'off'}.`;
/** Read when asking, because a PDF can open or close without anything else changing. */
export const withOpenPdf = (look?: string) =>
  look && document.querySelector('.pdf-page-card') ? `A PDF is open: size requests zoom the page, and the text size limits do not apply. ${look}` : look;
export type ReaderChange = { textSize?: TextSizeChange; pageColour?: ReaderTheme; listen?: boolean; fullScreen?: boolean };

export function nextTextSize(now: FontSizeKey, change: TextSizeChange): FontSizeKey {
  if (change !== 'bigger' && change !== 'smaller') return change;
  const at = TEXT_SIZES.indexOf(now) + (change === 'bigger' ? 1 : -1);
  return TEXT_SIZES[Math.min(TEXT_SIZES.length - 1, Math.max(0, at))];
}

/** Whatever the assistant sent, only what the reader can really do. */
export function readReaderChange(args: Record<string, unknown>): ReaderChange {
  const asked = String(args.textSize || '').toLowerCase();
  const size = NAMED[asked as keyof typeof NAMED] || asked;
  const colour = String(args.pageColour || '').toLowerCase();
  const textSize = TEXT_SIZES.find((s) => s === size.toUpperCase()) || (['bigger', 'smaller'] as const).find((s) => s === size.toLowerCase());
  const pageColour = (['paper', 'sepia', 'night'] as const).find((c) => c === colour);
  return { ...(textSize ? { textSize } : {}), ...(pageColour ? { pageColour } : {}), ...(args.listen === true ? { listen: true } : {}), ...(typeof args.fullScreen === 'boolean' ? { fullScreen: args.fullScreen } : {}) };
}

/** A PDF page has its own zoom instead of text sizes. It answers this, if one is open. */
const PDF_ZOOM = 'mempa:pdf-zoom';
export const zoomOpenPdf = (change: TextSizeChange) => !window.dispatchEvent(new CustomEvent(PDF_ZOOM, { detail: change, cancelable: true }));
export function onPdfZoom(zoom: (change: TextSizeChange) => void) {
  const listener = (e: Event) => {
    e.preventDefault();
    zoom((e as CustomEvent<TextSizeChange>).detail);
  };
  window.addEventListener(PDF_ZOOM, listener);
  return () => window.removeEventListener(PDF_ZOOM, listener);
}

const LISTEN = 'mempa:listen';
export const startListening = () => window.dispatchEvent(new Event(LISTEN));
export function onStartListening(play: () => void) {
  window.addEventListener(LISTEN, play);
  return () => window.removeEventListener(LISTEN, play);
}

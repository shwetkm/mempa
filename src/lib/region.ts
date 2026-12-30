import { useSyncExternalStore } from 'react';
import { fetchConnection } from './googleAuth';

/** Where the reader is. It decides prices, dates and whether Mempa can phone them. The language is a separate choice. */
export type Region = 'in' | 'us';

/** Picked by the reader. It always wins. */
const KEY = 'mempa_region_v1';
/** Where they last connected from, so only the very first visit has to wait for the answer. */
const SEEN_KEY = 'mempa_region_seen_v1';
const FIRST_VISIT_WAIT_MS = 1500;
const listeners = new Set<() => void>();
let current: Region | null = null;

const read = (key: string): Region | null => {
  try {
    const saved = window.localStorage.getItem(key);
    return saved === 'in' || saved === 'us' ? saved : null;
  } catch {
    return null;
  }
};
const show = (region: Region, key: string) => {
  try {
    window.localStorage.setItem(key, region);
  } catch {
    // Private mode: it lasts for this visit.
  }
  if (current === region) return;
  current = region;
  listeners.forEach((l) => l());
};

/** India until something says otherwise. */
export const getRegion = (): Region => (current ??= read(KEY) || read(SEEN_KEY) || 'in');
export const setRegion = (region: Region) => show(region, KEY);

/** Before the first paint, so prices do not change in front of someone. A slow answer still counts when it arrives. */
export async function prepareRegion() {
  if (read(KEY)) return;
  const asked = fetchConnection().then(({ region }) => {
    if (region && !read(KEY)) show(region, SEEN_KEY);
  });
  if (!read(SEEN_KEY)) await Promise.race([asked, new Promise((r) => setTimeout(r, FIRST_VISIT_WAIT_MS))]);
}

export const useRegion = (): Region =>
  useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, getRegion);

/** For dates and numbers: "14 January" in India, "January 14" in the US. */
export const localeOf = (lang: string): string =>
  lang === 'en' || lang === 'hinglish' ? (getRegion() === 'us' ? 'en-US' : 'en-IN') : `${lang === 'od' ? 'or' : lang}-IN`;

import { useSyncExternalStore } from 'react';

/** Where the reader is. It decides prices, dates and whether Mempa can phone them. The language is a separate choice. */
export type Region = 'in' | 'us';

const KEY = 'mempa_region_v1';
const listeners = new Set<() => void>();
let current: Region | null = null;

export function getRegion(): Region {
  if (current) return current;
  let saved: string | null = null;
  try {
    saved = window.localStorage.getItem(KEY);
  } catch {
    // Private mode: India, like any first visit.
  }
  current = saved === 'us' ? 'us' : 'in';
  return current;
}

export function setRegion(region: Region) {
  current = region;
  try {
    window.localStorage.setItem(KEY, region);
  } catch {
    // Private mode: the choice lasts for this visit.
  }
  listeners.forEach((l) => l());
}

export const useRegion = (): Region =>
  useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, getRegion);

/** For dates and numbers: "14 January" in India, "January 14" in the US. */
export const localeOf = (lang: string): string =>
  lang === 'en' || lang === 'hinglish' ? (getRegion() === 'us' ? 'en-US' : 'en-IN') : `${lang === 'od' ? 'or' : lang}-IN`;

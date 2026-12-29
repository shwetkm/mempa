import { useSyncExternalStore } from 'react';

/**
 * Only the page and Mempa. The browser allows true full screen just after a tap or a key press, so when
 * someone asks by voice, or on an iPhone, the page fills the window instead.
 */
let isOn = false;
const listeners = new Set<() => void>();

function show(on: boolean) {
  isOn = on;
  document.documentElement.toggleAttribute('data-full-screen', on);
  listeners.forEach((tell) => tell());
}

export function setFullScreen(on: boolean) {
  if (on !== isOn) show(on);
  // The whole document, not just the page, so Mempa's panel stays in view.
  if (on && !document.fullscreenElement) void document.documentElement.requestFullscreen?.().catch(() => undefined);
  if (!on && document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
}

export const isFullScreen = () => isOn;

if (typeof document !== 'undefined') {
  // Esc, or the browser's own way out
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && isOn) show(false);
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOn && !document.fullscreenElement && !e.defaultPrevented) show(false);
  });
}

const subscribe = (tell: () => void) => {
  listeners.add(tell);
  return () => void listeners.delete(tell);
};
export const useFullScreen = () => useSyncExternalStore(subscribe, isFullScreen, () => false);

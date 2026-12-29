import { Maximize2, Minimize2 } from 'lucide-react';
import { setFullScreen, useFullScreen } from '../lib/fullScreen';
import type { FontSizeKey, ReaderPreferences, ReaderTheme } from '../types/mempa';
import { TEXT_SIZES } from '../lib/readerLook';
import { useT } from '../lib/uiText';

/** Page colour and text size, above the page. In full screen only the way out is left. A PDF has its own zoom and no sepia. */
export function PageLook({
  theme,
  fontSize,
  isPdf,
  onChange,
}: {
  theme: ReaderTheme;
  fontSize: FontSizeKey;
  isPdf: boolean;
  onChange: (next: Partial<ReaderPreferences>) => void;
}) {
  const t = useT();
  const isFull = useFullScreen();
  const themes: [ReaderTheme, string][] = [
    ['paper', t('Paper', 'Paper')],
    ...(isPdf ? [] : [['sepia', t('Sepia', 'Sepia')] as [ReaderTheme, string]]),
    ['night', t('Night', 'Night')],
  ];
  const shown = isPdf && theme === 'sepia' ? 'paper' : theme;
  const sizeLabel = t('Text size', 'Text ka size');

  if (isFull) {
    const leave = t('Exit full screen', 'Full screen band karo');
    return (
      <button type="button" className="leave-full" onClick={() => setFullScreen(false)} aria-label={leave} title={leave}>
        <Minimize2 size={17} aria-hidden="true" />
      </button>
    );
  }

  return (
    <div className="page-look">
      <div role="group" aria-label={t('Page colour', 'Page ka rang')}>
        {themes.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={shown === id} onClick={() => onChange({ theme: id })}>
            <i data-swatch={id} aria-hidden="true" /> {label}
          </button>
        ))}
      </div>
      {!isPdf && (
        <div role="group" aria-label={sizeLabel}>
          {TEXT_SIZES.map((size) => (
            <button
              key={size}
              type="button"
              data-size={size}
              title={`${sizeLabel}: ${size}`}
              aria-label={`${sizeLabel}: ${size}`}
              aria-pressed={fontSize === size}
              onClick={() => onChange({ fontSize: size })}
            >
              A
            </button>
          ))}
        </div>
      )}
      <button type="button" className="page-look-full" onClick={() => setFullScreen(true)}>
        <Maximize2 size={16} aria-hidden="true" />
        <span>{t('Full screen', 'Full screen')}</span>
      </button>
    </div>
  );
}

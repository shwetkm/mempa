import type { FontSizeKey, ReaderPreferences, ReaderTheme } from '../types/mempa';
import { useT } from '../lib/uiText';

const SIZES: FontSizeKey[] = ['S', 'M', 'L', 'XL'];

/** Page colour and text size, always in view above the page. A PDF has its own zoom and no sepia. */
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
  const themes: [ReaderTheme, string][] = [
    ['paper', t('Paper', 'Paper')],
    ...(isPdf ? [] : [['sepia', t('Sepia', 'Sepia')] as [ReaderTheme, string]]),
    ['night', t('Night', 'Night')],
  ];
  const shown = isPdf && theme === 'sepia' ? 'paper' : theme;
  const sizeLabel = t('Text size', 'Text ka size');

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
          {SIZES.map((size) => (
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
    </div>
  );
}

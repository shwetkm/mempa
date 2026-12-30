import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { setRegion, useRegion, type Region } from '../lib/region';
import { showUiLang, useT } from '../lib/uiText';

/** Drawn, because Windows shows flag emoji as two letters. */
export function Flag({ region }: { region: Region }) {
  return region === 'in' ? (
    <svg viewBox="0 0 30 20" width="27" height="18" aria-hidden="true">
      <path fill="#fff" d="M0 0h30v20H0z" />
      <path fill="#f93" d="M0 0h30v6.67H0z" />
      <path fill="#138808" d="M0 13.33h30V20H0z" />
      <circle cx="15" cy="10" r="2.6" fill="none" stroke="#000080" strokeWidth=".6" />
      <path stroke="#000080" strokeWidth=".3" d="M12.4 10h5.2M15 7.4v5.2M13.16 8.16l3.68 3.68M16.84 8.16l-3.68 3.68" />
    </svg>
  ) : (
    <svg viewBox="0 0 30 20" width="27" height="18" aria-hidden="true">
      <path fill="#fff" d="M0 0h30v20H0z" />
      <path stroke="#b22234" strokeWidth="1.54" d="M0 .77h30M0 3.85h30M0 6.92h30M0 10h30M0 13.08h30M0 16.15h30M0 19.23h30" />
      <path fill="#3c3b6e" d="M0 0h13v10.77H0z" />
      <path stroke="#fff" strokeWidth="1" strokeLinecap="round" strokeDasharray="0 2.2" d="M1.2 1.6h11M2.3 3.5h9M1.2 5.4h11M2.3 7.3h9M1.2 9.2h11" />
    </svg>
  );
}

/** A flag that opens the other flags. The names are only for screen readers. */
export function RegionFlags() {
  const t = useT();
  const region = useRegion();
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const names: Record<Region, string> = { in: t('India', 'India'), us: t('United States', 'United States') };

  useEffect(() => {
    if (!isOpen) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setIsOpen(false);
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', close);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', close);
    };
  }, [isOpen]);

  return (
    <div className="lp-region" ref={ref}>
      <button type="button" aria-expanded={isOpen} aria-label={`${t('Your country', 'Aapka desh')}: ${names[region]}`} onClick={() => setIsOpen(!isOpen)}>
        <Flag region={region} />
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {isOpen && (
        <div role="group" aria-label={t('Your country', 'Aapka desh')}>
          {(['in', 'us'] as const).map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={region === id}
              aria-label={names[id]}
              onClick={() => {
                setRegion(id);
                setIsOpen(false);
                ref.current?.querySelector('button')?.focus();
                // The US page is in English. Other languages are still in Settings.
                if (id === 'us') void showUiLang('en');
              }}
            >
              <Flag region={id} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

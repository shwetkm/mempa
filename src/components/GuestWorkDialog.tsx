import { useEffect, useRef } from 'react';
import { useT } from '../lib/uiText';

/** Someone added things here as a guest. Only the person signing in knows if that was them. */
export function GuestWorkDialog({ titles, onYes, onNo, onClose }: { titles: string[]; onYes: () => void; onNo: () => void; onClose: () => void }) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const isOpen = titles.length > 0;
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (isOpen && !d.open) d.showModal();
    if (!isOpen && d.open) d.close();
  }, [isOpen]);

  return (
    <dialog ref={ref} className="mempa-dialog welcome" aria-labelledby="guest-work-title" onClose={onClose}>
      <h1 id="guest-work-title">{t('Did you add these?', 'Yeh aapne daale the?')}</h1>
      <p>{t('Someone tried Mempa on this browser without signing in, and added:', 'Is browser par kisi ne bina sign in kiye Mempa try kiya, aur yeh daala:')}</p>
      <ul className="guest-work-list">
        {titles.slice(0, 5).map((title, i) => (
          <li key={i}>{title}</li>
        ))}
        {titles.length > 5 && <li>{t(`and ${titles.length - 5} more`, `aur ${titles.length - 5}`)}</li>}
      </ul>
      <div className="welcome-more">
        <button type="button" className="btn btn-primary" onClick={onYes}>
          {t('Yes, add them to my account', 'Haan, mere account mein daalo')}
        </button>
        <button type="button" className="btn" onClick={onNo}>
          {t('No, not mine', 'Nahi, mere nahi hain')}
        </button>
      </div>
    </dialog>
  );
}

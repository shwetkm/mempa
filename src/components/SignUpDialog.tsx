import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useT } from '../lib/uiText';

/** Every "Sign up" button opens this. The Google button inside does the rest. */
export function SignUpDialog({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (open && d && !d.open) d.showModal();
    if (!open && d?.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="mempa-dialog lp-signup" aria-labelledby="lp-signup" onClose={onClose} {...({ closedby: 'any' } as Record<string, string>)}>
      <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label={t('Close', 'Band karo')}>
        <X size={18} />
      </button>
      <h2 id="lp-signup">{t('Create your Mempa account', 'Apna Mempa account banao')}</h2>
      <p>{t('Sign in with Google to start. Your books, notes and plan are saved to your account.', 'Google se sign in karke shuru karo. Books, notes aur plan aapke account mein save rehte hain.')}</p>
      {open && children}
      <p className="lp-note">
        {t('You can delete your account at any time.', 'Account kabhi bhi delete kar sakte ho.')} <a href="/privacy">{t('Privacy policy', 'Privacy policy')}</a>
      </p>
    </dialog>
  );
}

import { useEffect, useRef } from 'react';
import { loadGoogleIdentityScript, verifyGoogleCredential, type AuthUser } from '../lib/googleAuth';

type GoogleIdentity = {
  initialize: (cfg: { client_id: string; callback: (r: { credential?: string }) => void }) => void;
  renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
};

/** Google's own sign-in button. */
export function GoogleButton({
  clientId,
  onSignedIn,
  onBusy,
  onError,
}: {
  clientId: string;
  onSignedIn: (user: AuthUser) => void;
  onBusy?: (busy: boolean) => void;
  onError: (message: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const handlers = useRef({ onSignedIn, onBusy, onError });
  handlers.current = { onSignedIn, onBusy, onError };

  useEffect(() => {
    let cancelled = false;
    void loadGoogleIdentityScript()
      .then(() => {
        const id = (window as unknown as { google?: { accounts?: { id?: GoogleIdentity } } }).google?.accounts?.id;
        if (cancelled || !id || !box.current) return;
        id.initialize({
          client_id: clientId,
          callback: async (resp) => {
            if (!resp.credential) return;
            handlers.current.onBusy?.(true);
            handlers.current.onError('');
            try {
              handlers.current.onSignedIn(await verifyGoogleCredential(resp.credential));
            } catch (err) {
              handlers.current.onError(err instanceof Error ? err.message : 'Google sign-in did not work. Please try again.');
            } finally {
              handlers.current.onBusy?.(false);
            }
          },
        });
        box.current.innerHTML = '';
        id.renderButton(box.current, { type: 'standard', theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with', width: 248 });
      })
      .catch(() => {
        if (!cancelled) handlers.current.onError('Google sign-in could not load. Please try again later.');
      });
    return () => {
      cancelled = true;
    };
  }, [clientId]);

  return <div ref={box} />;
}

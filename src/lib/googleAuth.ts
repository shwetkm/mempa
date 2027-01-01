export type AuthUser = {
  id: string;
  email: string;
  name: string;
  picture?: string;
  provider: 'google' | 'local-preview' | 'demo';
};

export type AuthSessionState = {
  authenticated: boolean;
  configured: boolean;
  googleClientId: string | null;
  user: AuthUser | null;
  /** This copy of Mempa lets people in without an account */
  guestOpen?: boolean;
};

const PREVIEW_USER_KEY = 'mempa_preview_auth_user_v1';
const DEFAULT_MEMPA_GOOGLE_CLIENT_ID =
  '599889274149-qnpnvgrbqosih9m5sefbke8eh6ms45tp.apps.googleusercontent.com';

export function isLocalhostOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1';
}

function apiBase(): string {
  const configured = (import.meta.env?.VITE_API_BASE as string | undefined)?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  return '';
}

type Connection = { lang: string | null; region: 'in' | 'us' | null };
let connection: Promise<Connection> | null = null;

/** Where the visitor connects from: India or elsewhere, and a language to suggest. Asked once per visit; nulls when unsure. */
export function fetchConnection(): Promise<Connection> {
  connection ||= fetch(`${apiBase()}/api/auth/region`)
    .then((res) => (res.ok ? (res.json() as Promise<Connection>) : { lang: null, region: null }))
    .catch(() => ({ lang: null, region: null }));
  return connection;
}

export async function fetchAuthSession(): Promise<AuthSessionState> {
  const clientEnvId =
    (import.meta.env?.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() ||
    DEFAULT_MEMPA_GOOGLE_CLIENT_ID;
  try {
    const res = await fetch(`${apiBase()}/api/auth/google`, {
      method: 'GET',
      credentials: 'same-origin',
    });
    if (res.ok) {
      const data = (await res.json()) as AuthSessionState;
      const googleClientId = data.googleClientId || clientEnvId;
      if (data.authenticated && data.user) {
        return {
          authenticated: true,
          configured: Boolean(googleClientId),
          googleClientId,
          user: data.user,
        };
      }
      // Allow local preview session ONLY on localhost or when Google OAuth is not configured
      if (!googleClientId || isLocalhostOrigin()) {
        const preview = readPreviewUser();
        if (preview) {
          return {
            authenticated: true,
            configured: Boolean(googleClientId),
            googleClientId,
            user: preview,
          };
        }
      }
      return {
        authenticated: false,
        configured: Boolean(googleClientId),
        googleClientId,
        user: null,
        guestOpen: data.guestOpen === true,
      };
    }
  } catch {
    // Offline or static-only preview fallback
  }

  const preview = !clientEnvId ? readPreviewUser() : null;
  return {
    authenticated: Boolean(preview),
    configured: Boolean(clientEnvId),
    googleClientId: clientEnvId,
    user: preview,
  };
}

export async function verifyGoogleCredential(credential: string): Promise<AuthUser> {
  const res = await fetch(`${apiBase()}/api/auth/google`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ credential }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.authenticated || !data.user) {
    throw new Error(data.error || 'Google sign-in verification failed.');
  }
  return data.user as AuthUser;
}

/** Lets someone in without an account, where the server allows it. */
export async function enterAsGuest(): Promise<AuthUser> {
  const res = await fetch(`${apiBase()}/api/auth/demo`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ guest: true }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.user) throw new Error('Guest entry is closed.');
  return data.user as AuthUser;
}

function readPreviewUser(): AuthUser | null {
  try {
    const raw = window.localStorage.getItem(PREVIEW_USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthUser;
    return parsed && parsed.id ? parsed : null;
  } catch {
    return null;
  }
}

export async function signOutAuth(): Promise<void> {
  try {
    window.localStorage.removeItem(PREVIEW_USER_KEY);
  } catch {
    // ignore
  }
  try {
    const g = (window as unknown as { google?: { accounts?: { id?: { disableAutoSelect?: () => void } } } }).google;
    g?.accounts?.id?.disableAutoSelect?.();
  } catch {
    // ignore
  }
  try {
    await fetch(`${apiBase()}/api/auth/google`, {
      method: 'DELETE',
      credentials: 'same-origin',
    });
  } catch {
    // ignore
  }
}

let gsiScriptPromise: Promise<void> | null = null;

export function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  const win = window as unknown as { google?: { accounts?: { id?: unknown } } };
  if (win.google?.accounts?.id) return Promise.resolve();
  if (gsiScriptPromise) return gsiScriptPromise;

  gsiScriptPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Could not load Google Sign-In script.'));
    document.head.appendChild(script);
  });
  return gsiScriptPromise;
}

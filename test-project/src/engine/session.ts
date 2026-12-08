// src/engine/session.ts: the ENGINE-OWNED session store (VowWorks sign-in kernel). GENERATED from
// access-contract.json and FIXED: every write to it is refused (OR-02, owner 29 Nov 2026).
//
// The fixed route gate reads sessionStore.load(), isSignedIn() and hasRole(role). Screens read currentUser() and
// details() (what the server added to the session answer), and sign out with signOut(). The sign-in and sign-up forms
// are wired in ./auth-forms. The session is an HttpOnly cookie the server sets: nothing here stores a token.

export interface SessionUser {
  readonly id: string;
  readonly email: string;
  readonly name: string | null;
  readonly role: string | null;
  readonly roles: readonly string[];
}

/** What a sign-in or sign-up answered. */
export type SessionResult =
  | { readonly ok: true; readonly user: SessionUser }
  | { readonly ok: false; readonly status: number; readonly message: string; readonly code: string | null };

export const SESSION_ADDRESSES = {
  "loginPath": "/api/auth/login",
  "logoutPath": "/api/auth/logout",
  "sessionPath": "/api/auth/me",
  "signupPath": null,
  "signInPage": "/sign-in"
} as const;

function userOf(body: unknown): SessionUser | null {
  const user = (body as { user?: unknown } | null)?.user as Partial<SessionUser> | undefined;
  if (typeof user !== 'object' || user === null || typeof user.id !== 'string' || typeof user.email !== 'string') return null;
  const roles = Array.isArray(user.roles) ? user.roles.filter((r): r is string => typeof r === 'string') : [];
  return { id: user.id, email: user.email, name: typeof user.name === 'string' ? user.name : null, role: roles[0] ?? null, roles };
}

async function readJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

// One rule for "the same role", the server's own (case, spaces, underscores and hyphens do not count).
function roleKey(name: string): string {
  return name.trim().toLowerCase().replace(/[\s_-]+/g, ' ').trim();
}

function failureOf(status: number, body: unknown): SessionResult {
  const error = (body as { error?: { code?: unknown; message?: unknown } } | null)?.error;
  const message = typeof error?.message === 'string' && error.message !== '' ? error.message : status === 401 ? 'Invalid email or password.' : 'Something went wrong. Try again shortly.';
  return { ok: false, status, message, code: typeof error?.code === 'string' ? error.code : null };
}

export class SessionStore {
  private user: SessionUser | null = null;
  private extra: Readonly<Record<string, unknown>> = {};
  private readonly listeners = new Set<() => void>();

  private set(body: unknown): void {
    this.user = userOf(body);
    const { user: _user, ...rest } = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
    void _user;
    this.extra = this.user === null ? {} : rest;
    for (const listener of this.listeners) listener();
  }

  /** Who is signed in, from the server. Resolves (never rejects) when nobody is. */
  async load(): Promise<void> {
    try {
      const res = await fetch(SESSION_ADDRESSES.sessionPath, { credentials: 'include', headers: { accept: 'application/json' } });
      this.set(res.ok ? await readJson(res) : null);
    } catch {
      this.set(null);
    }
  }

  isSignedIn(): boolean {
    return this.user !== null;
  }

  hasRole(role: string): boolean {
    const wanted = roleKey(role);
    return this.user?.roles.some((r) => roleKey(r) === wanted) ?? false;
  }

  currentUser(): SessionUser | null {
    return this.user;
  }

  /** What the server added to the session answer (registerSessionDetails), e.g. the linked member. */
  details(): Readonly<Record<string, unknown>> {
    return this.extra;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private async post(path: string, payload: Readonly<Record<string, unknown>>): Promise<SessionResult> {
    try {
      const res = await fetch(path, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await readJson(res);
      if (!res.ok) return failureOf(res.status, body);
      this.set(body);
      const user = this.user as SessionUser | null;
      return user === null ? failureOf(500, null) : { ok: true, user };
    } catch {
      return failureOf(0, null);
    }
  }

  signIn(email: string, password: string): Promise<SessionResult> {
    return this.post(SESSION_ADDRESSES.loginPath, { email, password });
  }

  signUp(fields: Readonly<Record<string, unknown>>): Promise<SessionResult> {
    if (SESSION_ADDRESSES.signupPath === null) return Promise.resolve({ ok: false, status: 403, message: 'Accounts are created by staff.', code: 'sign_up_closed' });
    // An invitation link (<sign-up page>?invite=<token>) carries the person's token: the kernel admits only them.
    // Read from the address's fragment first (#invite=…: never sent to a server or in a Referer), then its query.
    const invite =
      typeof window === 'undefined'
        ? null
        : (new URLSearchParams(window.location.hash.replace(/^#/, '')).get('invite') ?? new URLSearchParams(window.location.search).get('invite'));
    return this.post(SESSION_ADDRESSES.signupPath, invite !== null && invite !== '' && !('invite' in fields) ? { ...fields, invite } : fields);
  }

  async signOut(): Promise<void> {
    try {
      await fetch(SESSION_ADDRESSES.logoutPath, { method: 'POST', credentials: 'include' });
    } finally {
      this.set(null);
    }
  }
}

/** The one session the whole application reads. */
export const sessionStore = new SessionStore();

/** Where to go after signing in: the address the gate put in `redirectTo` (this site's own paths only), else "/". */
export function redirectAfterSignIn(search: string = typeof window === 'undefined' ? '' : window.location.search): string {
  const target = new URLSearchParams(search).get('redirectTo');
  if (target === null || !target.startsWith('/') || target.startsWith('//') || target.startsWith('/\\')) return '/';
  return target === SESSION_ADDRESSES.signInPage ? '/' : target;
}

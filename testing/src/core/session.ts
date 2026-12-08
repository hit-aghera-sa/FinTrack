// src/core/session.ts
//
// The app has no sign-in: anyone who opens it is the one anonymous visitor (the client's answer: no login, anyone
// can use it). This store answers that straight away, with no network call.

/** The only role anyone holds. */
export const VISITOR_ROLE = 'visitor' as const;

export interface Session {
  signedIn: false;
  role: 'visitor';
}

export interface SessionStore {
  load(): Promise<Session>;
  current(): Session;
  isSignedIn(): boolean;
  hasRole(role: string): boolean;
}

const VISITOR_SESSION: Session = Object.freeze({ signedIn: false, role: VISITOR_ROLE });

/** The session every visitor has. */
export const sessionStore: SessionStore = {
  load(): Promise<Session> {
    return Promise.resolve(VISITOR_SESSION);
  },
  current(): Session {
    return VISITOR_SESSION;
  },
  isSignedIn(): boolean {
    return false;
  },
  hasRole(role: string): boolean {
    return role === VISITOR_ROLE;
  },
};

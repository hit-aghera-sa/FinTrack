// src/core/session.ts
//
// The session of an app anyone can open: there is no sign-in and no account (client answer CL-3). Every visitor is
// the one anonymous person who keeps the single list, so they are always "signed in" and hold every role.

export interface SessionStore {
  /** Loads who is signed in. Resolves at once: there is nothing to load. */
  load(): Promise<void>;
  /** Always true: every visitor uses the app straight away. */
  isSignedIn(): boolean;
  /** Always true: the single visitor may do everything the app offers. */
  hasRole(role: string): boolean;
}

class OpenAccessSession implements SessionStore {
  load(): Promise<void> {
    return Promise.resolve();
  }

  isSignedIn(): boolean {
    return true;
  }

  hasRole(_role: string): boolean {
    return true;
  }
}

/** The one session the whole application reads. */
export const sessionStore: SessionStore = new OpenAccessSession();

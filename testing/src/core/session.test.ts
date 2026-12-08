import { describe, expect, it } from 'vitest';
import { VISITOR_ROLE, sessionStore } from './session.js';

describe('sessionStore', () => {
  it('loads an anonymous visitor session at once', async () => {
    const session = await sessionStore.load();
    expect(session).toEqual({ signedIn: false, role: VISITOR_ROLE });
    expect(sessionStore.current()).toEqual(session);
  });

  it('is never signed in', () => {
    expect(sessionStore.isSignedIn()).toBe(false);
  });

  it('holds only the visitor role', () => {
    expect(sessionStore.hasRole('visitor')).toBe(true);
    expect(sessionStore.hasRole('admin')).toBe(false);
    expect(sessionStore.hasRole('')).toBe(false);
  });
});

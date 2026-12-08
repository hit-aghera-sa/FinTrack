import { describe, expect, it } from 'vitest';
import { sessionStore } from './session.js';

describe('sessionStore (open access)', () => {
  it('loads at once', async () => {
    await expect(sessionStore.load()).resolves.toBeUndefined();
  });

  it('treats every visitor as the single signed-in user', () => {
    expect(sessionStore.isSignedIn()).toBe(true);
  });

  it('grants every role', () => {
    expect(sessionStore.hasRole('owner')).toBe(true);
    expect(sessionStore.hasRole('anything else')).toBe(true);
  });
});

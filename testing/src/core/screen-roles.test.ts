import { describe, expect, it } from 'vitest';
import { SCREEN_ROLES, SIGN_IN_ROUTE, UNNAMED_SCREEN_ACCESS, accessForScreen } from './screen-roles.js';

describe('screen roles', () => {
  it('opens My Tasks and the shell to anyone', () => {
    expect(SCREEN_ROLES['/']).toBe('public');
    expect(SCREEN_ROLES['/__shell__']).toBe('public');
    expect(accessForScreen('/')).toEqual({ public: true, roles: [] });
    expect(accessForScreen('/__shell__')).toEqual({ public: true, roles: [] });
  });

  it('gives any unlisted path the public rule', () => {
    expect(UNNAMED_SCREEN_ACCESS).toBe('public');
    expect(accessForScreen('/completed')).toEqual({ public: true, roles: [] });
    expect(accessForScreen('/constructor')).toEqual({ public: true, roles: [] });
  });

  it('treats a trailing slash or query string as the same screen', () => {
    expect(accessForScreen('/__shell__/')).toEqual({ public: true, roles: [] });
    expect(accessForScreen('/?view=all')).toEqual({ public: true, roles: [] });
  });

  it('has no sign-in screen', () => {
    expect(SIGN_IN_ROUTE).toBeNull();
  });
});

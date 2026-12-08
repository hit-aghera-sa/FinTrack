import { describe, expect, it } from 'vitest';
import { SCREEN_ROLES, SIGN_IN_ROUTE, UNNAMED_SCREEN_ACCESS, getScreenAccess } from './screen-roles.js';

describe('screen roles', () => {
  it('marks the approved My Tasks screen as public', () => {
    expect(SCREEN_ROLES['/']).toBe('public');
    expect(getScreenAccess('/')).toBe('public');
  });

  it('treats every unlisted screen, including added pages, as public', () => {
    expect(UNNAMED_SCREEN_ACCESS).toBe('public');
    expect(getScreenAccess('/summary')).toBe('public');
    expect(getScreenAccess('/summary/')).toBe('public');
    expect(getScreenAccess('/somewhere/else?view=all')).toBe('public');
  });

  it('has no sign-in screen', () => {
    expect(SIGN_IN_ROUTE).toBeNull();
  });
});

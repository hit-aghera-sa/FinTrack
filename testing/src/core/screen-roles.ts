// src/core/screen-roles.ts
//
// SEEDED by the engine from the roles planned after payment. DATA, not code: who may OPEN each approved screen.
// src/app-composition.tsx is generated and FIXED and applies it before every approved screen: 'public' is anyone,
// 'signed-in' any signed-in visitor, a list any visitor holding one of its roles (sessionStore.hasRole). A screen
// this file does not name gets UNNAMED_SCREEN_ACCESS, except a sign-in, register or password screen, which is open.
// The guard only decides who may open a screen: the APIs enforce the roles and scope the rows by the signed-in user.
// Correct a wrong entry here (the roles are the SoW's role names); never rename these exports.
//
// This app has no sign-in (the client: no login, anyone can use it), so every screen is public.
export type ScreenAccess = 'public' | 'signed-in' | readonly string[];

/** Who may open each approved screen, by its route pattern. */
export const SCREEN_ROLES: Readonly<Record<string, ScreenAccess>> = {
  "/": "public",
  "/__shell__": "public",
};

/** Who may open an approved screen this file does not name. */
export const UNNAMED_SCREEN_ACCESS: 'public' | 'signed-in' = "public";

/** Where a visitor who must sign in is sent: the sign-in screen's address, or null when the app has none. */
export const SIGN_IN_ROUTE: string | null = null;

/** The same rule as an object: whether anyone may open the screen, and the roles that may when not. */
export interface ScreenAccessRule {
  public: boolean;
  roles: string[];
}

function patternOf(path: string): string {
  const withoutQuery = path.split(/[?#]/)[0] ?? '';
  const trimmed = withoutQuery.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

function ruleOf(access: ScreenAccess): ScreenAccessRule {
  if (access === 'public') return { public: true, roles: [] };
  if (access === 'signed-in') return { public: false, roles: [] };
  return { public: false, roles: [...access] };
}

/** Who may open the screen at `path`; a path this file does not name gets the unnamed-screen rule (public). */
export function accessForScreen(path: string): ScreenAccessRule {
  const pattern = patternOf(path);
  const access: ScreenAccess = Object.hasOwn(SCREEN_ROLES, pattern)
    ? (SCREEN_ROLES[pattern] ?? UNNAMED_SCREEN_ACCESS)
    : UNNAMED_SCREEN_ACCESS;
  return ruleOf(access);
}

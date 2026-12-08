// src/core/screen-roles.ts
//
// SEEDED by the engine from the roles planned after payment. DATA, not code: who may OPEN each approved screen.
// src/app-composition.tsx is generated and FIXED and applies it before every approved screen: 'public' is anyone,
// 'signed-in' any signed-in visitor, a list any visitor holding one of its roles (sessionStore.hasRole). A screen
// this file does not name gets UNNAMED_SCREEN_ACCESS, except a sign-in, register or password screen, which is open.
// The guard only decides who may open a screen: the APIs enforce the roles and scope the rows by the signed-in user.
// Correct a wrong entry here (the roles are the SoW's role names); never rename these exports.
//
// This app has no sign-in and no accounts (client answer CL-3): every screen, listed or not, is open to anyone.
export type ScreenAccess = 'public' | 'signed-in' | readonly string[];

/** Who may open each approved screen, by its route pattern. */
export const SCREEN_ROLES: Readonly<Record<string, ScreenAccess>> = {
  "/": "public",
};

/** Who may open an approved screen this file does not name: anyone, since nobody signs in. */
export const UNNAMED_SCREEN_ACCESS: 'public' | 'signed-in' = "public";

/** Where a visitor who must sign in is sent: the sign-in screen's address, or null when the app has none. */
export const SIGN_IN_ROUTE: string | null = null;

/** "/summary/" and "/summary" are the same screen; the query string and hash are not part of it; "/" stays "/". */
function patternOf(path: string): string {
  const bare = path.split(/[?#]/)[0] ?? '';
  const trimmed = bare.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

/** Who may open the screen at `path`. A screen this file does not list, including any added page, is public. */
export function getScreenAccess(path: string): ScreenAccess {
  const pattern = patternOf(path);
  const listed: ScreenAccess | undefined = SCREEN_ROLES[pattern];
  return listed ?? UNNAMED_SCREEN_ACCESS;
}

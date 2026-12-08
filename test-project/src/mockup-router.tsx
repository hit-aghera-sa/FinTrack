// src/mockup-router.tsx
//
// THE APPLICATION'S ROUTING — real URLs through the browser's own History API, so this app needs no
// routing library. Pages use two things from here: <Link> to move between pages, and navigate() to move
// from code (after saving a form, after deleting a record).
import { useEffect, useState, type AnchorHTMLAttributes, type MouseEvent, type ReactElement } from 'react';

/** The values of the `:name` parts of a route path — `/todos/:id` on `/todos/42` gives `{ id: '42' }`. */
export type RouteParams = Record<string, string>;

/** Fired on every in-app navigation; `usePathname` listens to it alongside the browser's `popstate`. */
const NAVIGATE_EVENT = 'app:navigate';

/** "/todos/" and "/todos" are the same page; "/" stays "/". Query string and hash are not part of the path. */
export function normalisePath(pathname: string): string {
  const path = pathname.split(/[?#]/)[0] ?? '';
  const trimmed = path.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

/** Whether a path segment stands for a value rather than a literal. */
export function hasParams(pattern: string): boolean {
  return normalisePath(pattern).split('/').some((part) => part.startsWith(':'));
}

/**
 * Whether `pathname` is the page described by `pattern`, and if so its parameter values.
 *
 * A parameter matches exactly one non-empty segment. Returns null when the path is a different page.
 */
export function matchPath(pattern: string, pathname: string): RouteParams | null {
  const patternParts = normalisePath(pattern).split('/');
  const pathParts = normalisePath(pathname).split('/');
  if (patternParts.length !== pathParts.length) return null;
  const params: RouteParams = {};
  for (let i = 0; i < patternParts.length; i += 1) {
    const expected = patternParts[i] ?? '';
    const actual = pathParts[i] ?? '';
    if (expected.startsWith(':')) {
      if (actual === '') return null;
      params[expected.slice(1)] = decodeURIComponent(actual);
      continue;
    }
    if (expected !== actual) return null;
  }
  return params;
}

/** Move to another page from code. */
export function navigate(to: string, options?: { replace?: boolean }): void {
  // The CURRENT PATH, not the whole address. Comparing against the hash too meant that once a stale
  // "#/account" was in the URL, navigating to /account looked like a no-op and the page never moved.
  const current = window.location.pathname + window.location.search;
  if (to !== current) {
    if (options?.replace === true) window.history.replaceState(null, '', to);
    else window.history.pushState(null, '', to);
  }
  window.dispatchEvent(new Event(NAVIGATE_EVENT));
}

/** The current URL path, kept in step with the browser (in-app navigation, Back and Forward). */
export function usePathname(): string {
  const [pathname, setPathname] = useState<string>(() => normalisePath(window.location.pathname));
  useEffect(() => {
    const sync = (): void => setPathname(normalisePath(window.location.pathname));
    window.addEventListener('popstate', sync);
    window.addEventListener(NAVIGATE_EVENT, sync);
    // React runs a child's effects before its parent's: a guard that redirects on its FIRST render calls
    // navigate() before this listener exists, so that event is never heard and the page stays on the old
    // route. Re-read the address once, now that we are listening.
    sync();
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener(NAVIGATE_EVENT, sync);
    };
  }, []);
  return pathname;
}

export interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  /** Where the link goes — a path of this app, e.g. `/todos/42`. */
  to: string;
}

/** A link to another page: a real `<a href>`, handled in-page on a plain click. */
export function Link({ to, onClick, children, ...rest }: LinkProps): ReactElement {
  const handleClick = (event: MouseEvent<HTMLAnchorElement>): void => {
    onClick?.(event);
    if (event.defaultPrevented) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(to);
  };
  return (
    <a href={to} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}

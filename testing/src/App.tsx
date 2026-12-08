// src/App.tsx — generated from the Mockup Preview the client approved
// (content 2b4da789626bb70b). Every route below is a screen they signed off, drawn by
// the container beside it; the ones the preview showed inside the sidebar and top bar are wrapped in
// the chrome component.
import type { ReactElement, ReactNode } from 'react';
import { hasParams, matchPath, navigate, normalisePath, usePathname, type RouteParams } from './mockup-router';
import { AppProviders, EXTRA_ROUTES, RouteGate } from './app-composition';
import AppShell from './components/AppShell';
import HomePage from './features/tasks/HomePage';
import './styles/mockup.css';

/** One approved screen: its address, whether the preview drew it inside the chrome, and the page. */
interface MockupRoute {
  readonly path: string;
  /** The frame this screen is drawn inside, or null when the preview drew it bare. */
  readonly chrome: ((props: { children?: ReactNode }) => JSX.Element) | null;
  readonly render: (params: RouteParams) => ReactElement;
}

export const ROUTES: readonly MockupRoute[] = [
  { path: "/", chrome: AppShell, render: () => <HomePage /> },
];

/** Where a click says it goes: the attributes the preview's own chrome already carries. */
function routeFromClickTarget(start: Element | null): string | null {
  for (let el = start; el !== null; el = el.parentElement) {
    const declared =
      el.getAttribute('data-route') ?? el.getAttribute('data-goto') ?? el.getAttribute('data-nav');
    if (declared !== null && declared.startsWith('/')) return declared;
    const href = el.getAttribute('href');
    if (href !== null && href.startsWith('#/')) return href.slice(1);
    // A real link out of the application: left alone.
    if (href !== null && href !== '' && !href.startsWith('#')) return null;
  }
  return null;
}

if (typeof document !== 'undefined') {
  // No cast: letting addEventListener infer from 'click' gives the DOM MouseEvent. Casting to
  // MouseEvent here would pick up React's type of that name if this file ever imports it, which
  // 'tsc --noEmit' refuses (TS2352) and the build's type-check gate would fail on.
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented) return;
    // A new-tab or new-window click is the browser's to handle, not ours.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const to = routeFromClickTarget(event.target as Element | null);
    if (to === null) return;
    event.preventDefault();
    navigate(to);
  });
}

/** Where an unknown address lands: the first screen of the approved preview. */
const HOME: MockupRoute = ROUTES[0] ?? { path: '/', chrome: null, render: () => <div /> };

function resolve(pathname: string): { route: MockupRoute; params: RouteParams } | null {
  const tables: ReadonlyArray<readonly MockupRoute[]> = [ROUTES, EXTRA_ROUTES];
  for (const table of tables) {
    const exact = table.find((r) => !hasParams(r.path) && normalisePath(r.path) === pathname);
    if (exact !== undefined) return { route: exact, params: {} };
  }
  for (const table of tables) {
    for (const r of table) {
      if (!hasParams(r.path)) continue;
      const params = matchPath(r.path, pathname);
      if (params !== null) return { route: r, params };
    }
  }
  return null;
}

export function App(): ReactElement {
  const pathname = usePathname();
  const found = resolve(pathname);
  const route = found === null ? HOME : found.route;
  const page = route.render(found === null ? {} : found.params);
  const Frame = route.chrome;
  return (
    <AppProviders>
      <RouteGate path={route.path}>{Frame === null ? page : <Frame>{page}</Frame>}</RouteGate>
    </AppProviders>
  );
}

export default App;

// src/core/app-providers.tsx
//
// SEEDED by the engine. The SHAPE is fixed and the BODY is yours (the session and HTTP core lane's).
//
// src/app-composition.tsx is generated and FIXED and renders the whole application inside AppExtraProviders. Put here
// only what the whole application needs (a context provider, a data client, an error boundary). Never a router, a
// route or a gate: the routes are fixed, and a page the mockup does not have goes in its feature's routes.tsx.
// Never rename this export.
//
// The app needs no session or data provider (nobody signs in; every screen calls the API through src/core/http.ts),
// so this is a passthrough. Its wrapper uses `display: contents`, so it adds no box to the layout; it only carries
// the test hook the acceptance suite waits for.
import type { ReactNode } from 'react';

export interface AppProvidersProps {
  children: ReactNode;
}

/** The test hook on the element around the whole application. */
export const APP_PROVIDERS_TEST_ID = 'open-access-session-http-core-page';

/** Around the whole application: passes its children through unchanged. */
export function AppProviders(props: AppProvidersProps): JSX.Element {
  return (
    <div data-testid={APP_PROVIDERS_TEST_ID} style={{ display: 'contents' }}>
      {props.children}
    </div>
  );
}

/** Around the whole application. */
export function AppExtraProviders(props: { children?: ReactNode }): JSX.Element {
  return <AppProviders>{props.children}</AppProviders>;
}

// src/core/app-providers.tsx
//
// SEEDED by the engine. The SHAPE is fixed and the BODY is yours (the session and HTTP core lane's).
//
// src/app-composition.tsx is generated and FIXED and renders the whole application inside AppExtraProviders. Put here
// only what the whole application needs (a context provider, a data client, an error boundary). Never a router, a
// route or a gate: the routes are fixed, and a page the mockup does not have goes in its feature's routes.tsx.
// Never rename this export.
//
// There is no sign-in, so there is no auth context: the providers only pass the application through.
import type { ReactNode } from 'react';

/** The test hook on the element around the whole application (it draws no box of its own). */
export const CORE_ROOT_TEST_ID = 'open-access-session-http-core-page';

export interface AppProvidersProps {
  children: ReactNode;
}

/** The application's providers. */
export function AppProviders(props: AppProvidersProps): JSX.Element {
  return <>{props.children}</>;
}

/** Around the whole application. */
export function AppExtraProviders(props: { children?: ReactNode }): JSX.Element {
  return (
    <div data-testid={CORE_ROOT_TEST_ID} style={{ display: 'contents' }}>
      <AppProviders>{props.children}</AppProviders>
    </div>
  );
}

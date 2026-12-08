// src/features/completed/routes.tsx
//
// SEEDED by the engine. The SHAPE is fixed and the BODY is yours (the lane that owns src/features/completed/).
//
// The pages of this feature that the approved mockup does not have go here, one entry each, at its full address
// with a leading slash: { path: '/help/search', render: () => <HelpSearchPage /> } (a `:name` part of the address
// arrives in render's params).
// src/app-composition.tsx is generated and FIXED: it adds COMPLETED_ROUTES after the approved screens (an approved address always
// wins, and a literal address of yours wins over an approved pattern such as '/help/:slug') and draws each page in
// the chrome of the approved screens that share the start of its address. Never rename this export, never put an
// approved screen's address here, and never import src/app-composition.tsx (it imports this file). A page that needs a
// signed-in visitor checks sessionStore (src/engine/session.ts) itself and sends the visitor to sign in.
import type { ReactElement } from 'react';
import type { RouteParams } from '../../mockup-router';
import { CompletedTasksPage } from './CompletedTasksPage.js';
import { COMPLETED_PAGE_TITLE, COMPLETED_PATH } from './completed-model.js';

/** One page of this feature the approved mockup does not have. */
export interface FeatureRoute {
  readonly path: string;
  /** The page's title. */
  readonly title: string;
  /** The page, ready to draw. */
  readonly element: JSX.Element;
  readonly render: (params: RouteParams) => ReactElement;
}

export const COMPLETED_ROUTES: readonly FeatureRoute[] = [
  {
    path: COMPLETED_PATH,
    title: COMPLETED_PAGE_TITLE,
    element: <CompletedTasksPage />,
    render: () => <CompletedTasksPage />,
  },
];

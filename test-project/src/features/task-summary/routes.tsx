// src/features/task-summary/routes.tsx
//
// SEEDED by the engine. The SHAPE is fixed and the BODY is yours (the lane that owns src/features/task-summary/).
//
// The pages of this feature that the approved mockup does not have go here, one entry each, at its full address
// with a leading slash: { path: '/help/search', render: () => <HelpSearchPage /> } (a `:name` part of the address
// arrives in render's params).
// src/app-composition.tsx is generated and FIXED: it adds TASK_SUMMARY_ROUTES after the approved screens (an approved address always
// wins, and a literal address of yours wins over an approved pattern such as '/help/:slug') and draws each page in
// the chrome of the approved screens that share the start of its address. Never rename this export, never put an
// approved screen's address here, and never import src/app-composition.tsx (it imports this file). A page that needs a
// signed-in visitor checks sessionStore (src/engine/session.ts) itself and sends the visitor to sign in.
import type { ReactElement } from 'react';
import type { RouteParams } from '../../mockup-router.js';
import { TASK_SUMMARY_PATH, TASK_SUMMARY_TITLE, TaskSummaryPage } from './TaskSummaryPage.js';

/**
 * One page of this feature the approved mockup does not have. `path`, `title` and `element` are the pinned contract;
 * `render` is what the generated composition calls to draw the page.
 */
export interface FeatureRoute {
  path: string;
  title: string;
  element: ReactElement;
  render: (params: RouteParams) => ReactElement;
}

export const TASK_SUMMARY_ROUTES: FeatureRoute[] = [
  {
    path: TASK_SUMMARY_PATH,
    title: TASK_SUMMARY_TITLE,
    element: <TaskSummaryPage />,
    render: () => <TaskSummaryPage />,
  },
];

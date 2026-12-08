// Completed tasks progress page: a task ticked off on My Tasks is shown on /completed.
import { test, expect } from '@playwright/test';
import { captureFeature, captureRoute, settle } from '../support/capture';
import {
  COMPLETED_ROUTE,
  HOME_ROUTE,
  TaskTracker,
  createTodo,
  openHome,
  showRoute,
  toggleDoneOnScreen,
  uniqueTitle,
} from '../support/todos';

const SLUG = 'completed-tasks-progress-page';
const tracker = new TaskTracker();

test.describe('@feature:completed-tasks-progress-page completed tasks', () => {
  test.afterEach(async ({ page }) => {
    await showRoute(page, COMPLETED_ROUTE);
    await settle(page);
    await captureFeature(page, SLUG);
  });

  test.afterEach(async ({ request }) => {
    await tracker.clear(request);
  });

  test('a task ticked off on My Tasks is listed on the completed tasks page', async ({ page, request }) => {
    const todo = await createTodo(request, uniqueTitle('Finished errand'));
    tracker.track(todo.id);

    await openHome(page);
    await toggleDoneOnScreen(page, request, todo, true);
    await settle(page);
    await captureRoute(page, SLUG, HOME_ROUTE);

    await page.goto(COMPLETED_ROUTE);
    const root = page.getByTestId('completed-tasks-progress-page-page');
    await expect(root).toBeVisible({ timeout: 30_000 });
    await expect(root.getByText(todo.title).filter({ visible: true }).first()).toBeVisible();
  });
});

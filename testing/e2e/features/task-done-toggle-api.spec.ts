// Task done toggle API: the checkbox on each row ticks a task off and back, and the stored state survives a reload.
import { test, expect } from '@playwright/test';
import { captureFeature, settle } from '../support/capture';
import {
  HOME_ROUTE,
  TaskTracker,
  createTodo,
  doneCheckbox,
  openHome,
  reloadHome,
  showRoute,
  toggleDoneOnScreen,
  uniqueTitle,
} from '../support/todos';

const SLUG = 'task-done-toggle-api';
const tracker = new TaskTracker();

test.describe('@feature:task-done-toggle-api ticking tasks off', () => {
  test.afterEach(async ({ page }) => {
    await showRoute(page, HOME_ROUTE);
    await settle(page);
    await captureFeature(page, SLUG);
  });

  test.afterEach(async ({ request }) => {
    await tracker.clear(request);
  });

  test('@clarification:CL-5 each task in the list has a done toggle that ticks it off and back, and it is kept after a reload', async ({ page, request }) => {
    const todo = await createTodo(request, uniqueTitle('Toggle task'));
    tracker.track(todo.id);

    await openHome(page);
    await expect(doneCheckbox(page, todo.title)).toBeVisible();
    await expect(doneCheckbox(page, todo.title)).not.toBeChecked();

    await toggleDoneOnScreen(page, request, todo, true);
    await reloadHome(page);
    await expect(doneCheckbox(page, todo.title)).toBeChecked();

    await toggleDoneOnScreen(page, request, todo, false);
    await reloadHome(page);
    await expect(doneCheckbox(page, todo.title)).not.toBeChecked();
  });
});

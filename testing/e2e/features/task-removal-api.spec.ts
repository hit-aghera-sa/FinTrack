// Task removal API: DELETE /api/todos/:id removes a task permanently.
import { test, expect } from '@playwright/test';
import { captureFeature, settle } from '../support/capture';
import {
  HOME_ROUTE,
  TaskTracker,
  createTodo,
  findTodoById,
  openHome,
  reloadHome,
  showRoute,
  taskRow,
  todoUrl,
  uniqueTitle,
} from '../support/todos';

const SLUG = 'task-removal-api';
const tracker = new TaskTracker();

test.describe('@feature:task-removal-api removing tasks', () => {
  test.afterEach(async ({ page }) => {
    await showRoute(page, HOME_ROUTE);
    await settle(page);
    await captureFeature(page, SLUG);
  });

  test.afterEach(async ({ request }) => {
    await tracker.clear(request);
  });

  test('DELETE /api/todos/:id removes the task for good', async ({ page, request }) => {
    const created = await createTodo(request, uniqueTitle('Removed task'));
    tracker.track(created.id);

    await openHome(page);
    await expect(taskRow(page, created.title)).toBeVisible();

    const response = await request.delete(todoUrl(created.id));
    expect(response.status()).toBe(204);
    expect(await findTodoById(request, created.id)).toBeUndefined();

    await reloadHome(page);
    await expect(taskRow(page, created.title)).toHaveCount(0);
  });

  test('DELETE /api/todos/:id answers 404 once the task is gone', async ({ request }) => {
    const created = await createTodo(request, uniqueTitle('Twice removed'));
    tracker.track(created.id);

    const first = await request.delete(todoUrl(created.id));
    expect(first.status()).toBe(204);
    const second = await request.delete(todoUrl(created.id));
    expect(second.status()).toBe(404);
  });
});

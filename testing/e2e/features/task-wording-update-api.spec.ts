// Task wording update API: PATCH /api/todos/:id rewrites a task's title, refuses a blank one and answers 404 for a
// task that does not exist.
import { test, expect } from '@playwright/test';
import { captureFeature, settle } from '../support/capture';
import {
  HOME_ROUTE,
  MISSING_TODO_ID,
  TaskTracker,
  createTodo,
  findTodoById,
  openHome,
  readTodo,
  showRoute,
  taskRow,
  todoUrl,
  uniqueTitle,
} from '../support/todos';

const SLUG = 'task-wording-update-api';
const tracker = new TaskTracker();

test.describe('@feature:task-wording-update-api rewording tasks', () => {
  test.afterEach(async ({ page }) => {
    await showRoute(page, HOME_ROUTE);
    await settle(page);
    await captureFeature(page, SLUG);
  });

  test.afterEach(async ({ request }) => {
    await tracker.clear(request);
  });

  test('PATCH /api/todos/:id saves the new trimmed wording', async ({ page, request }) => {
    const created = await createTodo(request, uniqueTitle('Wording before'));
    tracker.track(created.id);
    const renamed = uniqueTitle('Wording after');

    const response = await request.patch(todoUrl(created.id), { data: { title: `  ${renamed}  ` } });
    expect(response.status()).toBe(200);
    const updated = await readTodo(response);
    expect(updated.id).toBe(created.id);
    expect(updated.title).toBe(renamed);
    expect(Date.parse(updated.updatedAt)).toBeGreaterThanOrEqual(Date.parse(created.updatedAt));
    expect((await findTodoById(request, created.id))?.title).toBe(renamed);

    await openHome(page);
    await expect(taskRow(page, renamed)).toBeVisible();
    await expect(taskRow(page, created.title)).toHaveCount(0);
  });

  test('PATCH /api/todos/:id refuses a blank title and keeps the stored wording', async ({ request }) => {
    const created = await createTodo(request, uniqueTitle('Wording kept'));
    tracker.track(created.id);

    const response = await request.patch(todoUrl(created.id), { data: { title: '   ' } });
    expect(response.status()).toBe(400);
    expect((await findTodoById(request, created.id))?.title).toBe(created.title);
  });

  test('PATCH /api/todos/:id answers 404 for a task that does not exist', async ({ request }) => {
    const response = await request.patch(todoUrl(MISSING_TODO_ID), { data: { title: uniqueTitle('Nobody home') } });
    expect(response.status()).toBe(404);
  });
});

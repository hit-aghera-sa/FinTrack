// Task data layer & schema: each task is stored with a server id, a trimmed title, its done state and timestamps,
// and stored tasks survive a reload.
import { test, expect } from '@playwright/test';
import { captureFeature, settle } from '../support/capture';
import {
  HOME_ROUTE,
  TODOS_API,
  TODO_FIELDS,
  TaskTracker,
  UUID_PATTERN,
  createTodo,
  findTodoById,
  openHome,
  readTodo,
  reloadHome,
  showRoute,
  taskRow,
  uniqueTitle,
} from '../support/todos';

const SLUG = 'task-data-layer-schema';
const tracker = new TaskTracker();

test.describe('@feature:task-data-layer-schema stored tasks', () => {
  test.afterEach(async ({ page }) => {
    await showRoute(page, HOME_ROUTE);
    await settle(page);
    await captureFeature(page, SLUG);
  });

  test.afterEach(async ({ request }) => {
    await tracker.clear(request);
  });

  test('a new task gets a server id, a trimmed title, done false and timestamps', async ({ request }) => {
    const title = uniqueTitle('Data layer task');
    const response = await request.post(TODOS_API, { data: { title: `   ${title}   ` } });
    expect(response.status()).toBe(201);
    const todo = await readTodo(response);
    tracker.track(todo.id);

    expect(todo.id).toMatch(UUID_PATTERN);
    expect(todo.title).toBe(title);
    expect(todo.done).toBe(false);
    expect(Number.isNaN(Date.parse(todo.createdAt))).toBe(false);
    expect(Number.isNaN(Date.parse(todo.updatedAt))).toBe(false);
  });

  test('@clarification:CL-2 each task holds just a title, with its done state and system fields', async ({ page, request }) => {
    const title = uniqueTitle('Just a title');
    const response = await request.post(TODOS_API, { data: { title } });
    expect(response.status()).toBe(201);
    const body: unknown = await response.json();
    const todo = await readTodo(response);
    tracker.track(todo.id);

    const keys = typeof body === 'object' && body !== null ? Object.keys(body).sort() : [];
    expect(keys).toEqual([...TODO_FIELDS]);

    await openHome(page);
    await expect(taskRow(page, title)).toBeVisible();
  });

  test('stored tasks are still there after the page is reloaded', async ({ page, request }) => {
    const todo = await createTodo(request, uniqueTitle('Kept task'));
    tracker.track(todo.id);

    await openHome(page);
    await expect(taskRow(page, todo.title)).toBeVisible();
    await reloadHome(page);
    await expect(taskRow(page, todo.title)).toBeVisible();

    const again = await findTodoById(request, todo.id);
    expect(again?.title).toBe(todo.title);
    expect(again?.createdAt).toBe(todo.createdAt);
  });
});

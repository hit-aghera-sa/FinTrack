// Add task API: POST /api/todos creates a task with a trimmed title, and refuses a blank or over-long title.
import { test, expect } from '@playwright/test';
import { captureFeature, settle } from '../support/capture';
import {
  HOME_ROUTE,
  TITLE_MAX_LENGTH,
  TODOS_API,
  TaskTracker,
  findTodoById,
  listTodos,
  openHome,
  readTodo,
  showRoute,
  taskRow,
  uniqueTitle,
} from '../support/todos';

const SLUG = 'add-task-api';
const tracker = new TaskTracker();

test.describe('@feature:add-task-api adding tasks', () => {
  test.afterEach(async ({ page }) => {
    await showRoute(page, HOME_ROUTE);
    await settle(page);
    await captureFeature(page, SLUG);
  });

  test.afterEach(async ({ request }) => {
    await tracker.clear(request);
  });

  test('POST /api/todos creates a not-done task with a trimmed title', async ({ page, request }) => {
    const title = uniqueTitle('Added through the API');
    const response = await request.post(TODOS_API, { data: { title: `  ${title}  ` } });
    expect(response.status()).toBe(201);
    const todo = await readTodo(response);
    tracker.track(todo.id);

    expect(todo.title).toBe(title);
    expect(todo.done).toBe(false);
    expect((await findTodoById(request, todo.id))?.title).toBe(title);

    await openHome(page);
    await expect(taskRow(page, title)).toBeVisible();
  });

  test('POST /api/todos refuses a blank title and stores nothing', async ({ request }) => {
    const before = (await listTodos(request)).length;
    const response = await request.post(TODOS_API, { data: { title: '    ' } });
    expect(response.status()).toBe(400);
    expect((await listTodos(request)).length).toBe(before);
  });

  test('POST /api/todos refuses a title longer than 500 characters', async ({ request }) => {
    const before = (await listTodos(request)).length;
    const response = await request.post(TODOS_API, { data: { title: 'a'.repeat(TITLE_MAX_LENGTH + 1) } });
    expect(response.status()).toBe(400);
    expect((await listTodos(request)).length).toBe(before);
  });
});

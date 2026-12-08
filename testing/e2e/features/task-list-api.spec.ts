// Task list API: GET /api/todos lists every stored task, and My Tasks shows them.
import { test, expect } from '@playwright/test';
import { captureFeature, settle } from '../support/capture';
import {
  HOME_ROUTE,
  TODOS_API,
  TaskTracker,
  createTodo,
  listTodos,
  openHome,
  showRoute,
  taskRow,
  uniqueTitle,
  type TodoRecord,
} from '../support/todos';

const SLUG = 'task-list-api';
const tracker = new TaskTracker();

test.describe('@feature:task-list-api listing tasks', () => {
  test.afterEach(async ({ page }) => {
    await showRoute(page, HOME_ROUTE);
    await settle(page);
    await captureFeature(page, SLUG);
  });

  test.afterEach(async ({ request }) => {
    await tracker.clear(request);
  });

  test('GET /api/todos lists every stored task and My Tasks shows them', async ({ page, request }) => {
    const first = await createTodo(request, uniqueTitle('Listed errand'));
    tracker.track(first.id);
    const second = await createTodo(request, uniqueTitle('Listed chore'));
    tracker.track(second.id);

    const response = await request.get(TODOS_API);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type'] ?? '').toContain('application/json');

    const todos = await listTodos(request);
    const ids = todos.map((todo: TodoRecord) => todo.id);
    expect(ids).toContain(first.id);
    expect(ids).toContain(second.id);
    const listed = todos.find((todo: TodoRecord) => todo.id === first.id);
    expect(listed?.title).toBe(first.title);
    expect(listed?.done).toBe(false);

    await openHome(page);
    await expect(taskRow(page, first.title)).toBeVisible();
    await expect(taskRow(page, second.title)).toBeVisible();
  });
});

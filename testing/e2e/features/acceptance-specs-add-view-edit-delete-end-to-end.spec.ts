// The client's acceptance check (CL-4): add, view, edit and delete all work end to end on My Tasks at /, and every
// change is still there after a reload.
import { test, expect } from '@playwright/test';
import { captureFeature, settle } from '../support/capture';
import {
  HOME_ROUTE,
  TaskTracker,
  addTaskThroughForm,
  createTodo,
  findTodoById,
  isFixtureTitle,
  listTodos,
  reloadHome,
  removeTask,
  renameTask,
  showRoute,
  storedTodoTitled,
  taskRow,
  uniqueTitle,
  waitForHomeReady,
  type TodoRecord,
} from '../support/todos';

const SLUG = 'acceptance-specs-add-view-edit-delete-end-to-end';
const tracker = new TaskTracker();

test.describe('@feature:acceptance-specs-add-view-edit-delete-end-to-end add, view, edit and delete on My Tasks', () => {
  test.afterEach(async ({ page }) => {
    await showRoute(page, HOME_ROUTE);
    await settle(page);
    await captureFeature(page, SLUG);
  });

  test.afterEach(async ({ request }) => {
    await tracker.clear(request);
  });

  test('view: opening / shows the tasks stored in the database', async ({ page, request }) => {
    const older = await createTodo(request, uniqueTitle('Stored errand'));
    tracker.track(older.id);
    const newer = await createTodo(request, uniqueTitle('Stored chore'));
    tracker.track(newer.id);

    const storedBefore = await listTodos(request);
    await page.goto(HOME_ROUTE);
    await waitForHomeReady(page);

    await expect(taskRow(page, older.title)).toBeVisible();
    await expect(taskRow(page, newer.title)).toBeVisible();

    // Tasks other specs create and remove while this one runs come and go; the seeded ones and ours stay put.
    const stable = storedBefore.filter(
      (todo: TodoRecord) => todo.id === older.id || todo.id === newer.id || !isFixtureTitle(todo.title),
    );
    const newestFirst = [...stable].sort(
      (a: TodoRecord, b: TodoRecord) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
    );
    for (const todo of newestFirst.slice(0, 20)) {
      await expect(taskRow(page, todo.title).first(), `the stored task "${todo.title}" is listed`).toBeVisible();
    }
  });

  test('@clarification:CL-4 add, edit and delete each work end to end and survive a reload', async ({ page, request }) => {
    await page.goto(HOME_ROUTE);
    await waitForHomeReady(page);

    // Add
    const original = uniqueTitle('Acceptance draft');
    await addTaskThroughForm(page, original);
    const stored = await storedTodoTitled(request, original);
    tracker.track(stored.id);
    await reloadHome(page);
    await expect(taskRow(page, original)).toBeVisible();

    // Edit
    const renamed = uniqueTitle('Acceptance final');
    await renameTask(page, request, stored, renamed);
    await expect(taskRow(page, renamed)).toBeVisible();
    await expect
      .poll(async () => (await findTodoById(request, stored.id))?.title, { message: 'the new wording is stored', timeout: 10_000 })
      .toBe(renamed);
    await reloadHome(page);
    await expect(taskRow(page, renamed)).toBeVisible();
    await expect(taskRow(page, original)).toHaveCount(0);

    // Delete
    await removeTask(page, request, { ...stored, title: renamed });
    await expect(taskRow(page, renamed)).toHaveCount(0);
    await expect
      .poll(async () => (await findTodoById(request, stored.id)) === undefined, { message: 'the task is gone from the database', timeout: 10_000 })
      .toBe(true);
    await reloadHome(page);
    await expect(taskRow(page, renamed)).toHaveCount(0);
  });
});

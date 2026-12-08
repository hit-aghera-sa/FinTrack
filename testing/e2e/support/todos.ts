// e2e/support/todos.ts
//
// Shared helpers for the acceptance suite. They reach the app ONLY through the browser (page) and its HTTP API
// (request); nothing here imports from src/. Fixture titles are readable words with a letter-only suffix.
import { expect, type APIRequestContext, type APIResponse, type Locator, type Page } from '@playwright/test';

/** A task as the API answers it. */
export interface TodoRecord {
  readonly id: string;
  readonly title: string;
  readonly done: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** How an edit or delete was carried out: through the screen's own controls, or through the API. */
export type ActionPath = 'screen' | 'api';

export const TODOS_API = '/api/todos';
export const HOME_ROUTE = '/';
export const COMPLETED_ROUTE = '/completed';
export const TITLE_MAX_LENGTH = 500;
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A well-formed id no stored task has. */
export const MISSING_TODO_ID = '6f1c2a3e-4b5d-4c7e-9f80-a1b2c3d4e5f6';
/** Every field a stored task carries, sorted (SoW 2.2: just a title, its done state and system fields). */
export const TODO_FIELDS: readonly string[] = ['createdAt', 'done', 'id', 'title', 'updatedAt'];

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
const FIXTURE_SUFFIX = / run-[a-z]{6}$/;

/** A readable, unique task title: "<label> run-<letters>". */
export function uniqueTitle(label: string): string {
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += LETTERS.charAt(Math.floor(Math.random() * LETTERS.length));
  }
  return `${label} run-${suffix}`;
}

/** Whether a title was made by uniqueTitle (a task some spec created and will remove). */
export function isFixtureTitle(title: string): boolean {
  return FIXTURE_SUFFIX.test(title);
}

export function todoUrl(id: string): string {
  return `${TODOS_API}/${encodeURIComponent(id)}`;
}

/** The remaining-count line as the SoW words it (4.5). */
export function remainingLabel(count: number): string {
  return count === 1 ? '1 task left' : `${count} tasks left`;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A task record from an API body, or null when the body is not one. */
export function asTodo(value: unknown): TodoRecord | null {
  if (!isObject(value)) return null;
  const id = value.id;
  const title = value.title;
  const done = value.done;
  if (typeof id !== 'string' || typeof title !== 'string' || typeof done !== 'boolean') return null;
  return {
    id,
    title,
    done,
    createdAt: String(value.createdAt),
    updatedAt: String(value.updatedAt),
  };
}

/** The task record a response carries; fails the test when it carries none. */
export async function readTodo(response: APIResponse): Promise<TodoRecord> {
  const body: unknown = await response.json();
  const todo = asTodo(body);
  expect(todo, 'the API answers with a task record').not.toBeNull();
  if (todo === null) throw new Error('The API did not answer with a task record');
  return todo;
}

/** Every stored task, as GET /api/todos lists them. */
export async function listTodos(request: APIRequestContext): Promise<TodoRecord[]> {
  const response = await request.get(TODOS_API);
  expect(response.status(), 'GET /api/todos').toBe(200);
  const body: unknown = await response.json();
  expect(Array.isArray(body), 'GET /api/todos answers a JSON array').toBe(true);
  const todos: TodoRecord[] = [];
  if (!Array.isArray(body)) return todos;
  const items: unknown[] = body;
  for (const item of items) {
    const todo = asTodo(item);
    if (todo !== null) todos.push(todo);
  }
  return todos;
}

export async function findTodoById(request: APIRequestContext, id: string): Promise<TodoRecord | undefined> {
  const todos = await listTodos(request);
  return todos.find((todo: TodoRecord) => todo.id === id);
}

export async function findTodoByTitle(request: APIRequestContext, title: string): Promise<TodoRecord | undefined> {
  const todos = await listTodos(request);
  return todos.find((todo: TodoRecord) => todo.title === title);
}

/** The stored task with this title, waiting briefly for the save to land. */
export async function storedTodoTitled(request: APIRequestContext, title: string): Promise<TodoRecord> {
  await expect
    .poll(async () => (await findTodoByTitle(request, title)) !== undefined, {
      message: `a stored task titled "${title}"`,
      timeout: 10_000,
    })
    .toBe(true);
  const todo = await findTodoByTitle(request, title);
  if (todo === undefined) throw new Error(`No stored task titled "${title}"`);
  return todo;
}

/** Creates a task through POST /api/todos. */
export async function createTodo(request: APIRequestContext, title: string): Promise<TodoRecord> {
  const response = await request.post(TODOS_API, { data: { title } });
  expect(response.status(), 'POST /api/todos').toBe(201);
  return readTodo(response);
}

/** Removes a task the test created, ignoring the answer (it may already be gone). */
export async function deleteTodoQuietly(request: APIRequestContext, id: string): Promise<void> {
  try {
    await request.delete(todoUrl(id));
  } catch {
    // Already gone or the server stopped: nothing left to tidy.
  }
}

/** The tasks a spec created, removed after each test so the shared list stays tidy. */
export class TaskTracker {
  private readonly ids = new Set<string>();

  track(id: string): void {
    this.ids.add(id);
  }

  async clear(request: APIRequestContext): Promise<void> {
    const ids = [...this.ids];
    this.ids.clear();
    for (const id of ids) {
      await deleteTodoQuietly(request, id);
    }
  }
}

/** The add form's text field (the mechanical screen's `new-task` field). */
export function newTaskField(page: Page): Locator {
  return page.locator('input[name="new-task"], textarea[name="new-task"]').filter({ visible: true }).first();
}

/** The add form's "Add task" control. */
export function addTaskButton(page: Page): Locator {
  return page.locator('[data-vw-action="add-task"]').filter({ visible: true }).first();
}

/** Every visible task row on My Tasks. */
export function taskRows(page: Page): Locator {
  return page.locator('[data-vw-row]').filter({ visible: true });
}

/** The visible row showing this title. */
export function taskRow(page: Page, title: string): Locator {
  return page.locator('[data-vw-row]').filter({ hasText: title }).filter({ visible: true });
}

/** The done checkbox in the row showing this title. */
export function doneCheckbox(page: Page, title: string): Locator {
  return taskRow(page, title).locator('[data-vw-action="mark-done"]');
}

/** Waits until My Tasks has finished loading its real data (not the loading skeleton, not the error). */
export async function waitForHomeReady(page: Page): Promise<void> {
  await expect(
    page.locator('[data-vw-action="add-task"], [data-testid="home-error"]').filter({ visible: true }).first(),
  ).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('home-loading')).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByTestId('home-error'), 'My Tasks loads without an error').toHaveCount(0);
  await expect(addTaskButton(page)).toBeVisible();
}

export async function openHome(page: Page): Promise<void> {
  await page.goto(HOME_ROUTE);
  await waitForHomeReady(page);
}

export async function reloadHome(page: Page): Promise<void> {
  await page.reload();
  await waitForHomeReady(page);
}

/** Puts the page on `path` (for the capture), whatever state the test left it in. */
export async function showRoute(page: Page, path: string): Promise<void> {
  let current = '';
  try {
    current = new URL(page.url()).pathname;
  } catch {
    current = '';
  }
  if (current === path) return;
  try {
    await page.goto(path);
  } catch {
    // The capture still records whatever the page shows.
  }
}

/** Adds a task through the add form and waits for it to appear in the list. */
export async function addTaskThroughForm(page: Page, title: string): Promise<void> {
  await newTaskField(page).fill(title);
  await addTaskButton(page).click();
  await expect(taskRow(page, title)).toBeVisible({ timeout: 15_000 });
}

async function appeared(locator: Locator, timeout: number): Promise<boolean> {
  return locator.waitFor({ state: 'visible', timeout }).then(
    () => true,
    () => false,
  );
}

const TEXT_FIELD = 'input:not([type="checkbox"]):not([type="hidden"]):not([type="radio"]), textarea';

/**
 * Changes a task's wording. Uses the row's own Edit control when the screen offers a working one (Edit, type, then
 * Save or Enter), whether the field opens in the row or in a dialog; otherwise PATCH /api/todos/:id and a reload.
 * Either way the caller checks the screen afterwards.
 */
export async function renameTask(page: Page, request: APIRequestContext, todo: TodoRecord, newTitle: string): Promise<ActionPath> {
  const row = taskRow(page, todo.title);
  await expect(row).toBeVisible();
  const index = await row.first().getAttribute('data-vw-row');
  const editButton = row.getByRole('button', { name: /^\s*edit\b/i });
  if ((await editButton.count()) > 0) {
    await editButton.first().click();
    const inRow =
      index === null ? page.locator('[data-vw-row="__none__"]') : page.locator(`[data-vw-row="${index}"]`).locator(TEXT_FIELD);
    const inDialog = page.locator('[role="dialog"]').locator(TEXT_FIELD);
    const field = inRow.or(inDialog).filter({ visible: true }).first();
    if (await appeared(field, 3_000)) {
      await field.fill(newTitle);
      const save = page.getByRole('button', { name: /^\s*save\b/i });
      if ((await save.count()) > 0) {
        await save.first().click();
      } else {
        await field.press('Enter');
      }
      await expect(taskRow(page, newTitle)).toBeVisible({ timeout: 15_000 });
      return 'screen';
    }
    await page.keyboard.press('Escape');
  }
  const response = await request.patch(todoUrl(todo.id), { data: { title: newTitle } });
  expect(response.status(), 'PATCH /api/todos/:id').toBe(200);
  await reloadHome(page);
  return 'api';
}

/**
 * Removes a task. Uses the row's own Delete control and the "Delete this task?" confirmation when the screen offers a
 * working one; otherwise DELETE /api/todos/:id and a reload. Either way the caller checks the screen afterwards.
 */
export async function removeTask(page: Page, request: APIRequestContext, todo: TodoRecord): Promise<ActionPath> {
  const row = taskRow(page, todo.title);
  await expect(row).toBeVisible();
  const deleteButton = row.getByRole('button', { name: /^\s*delete\b/i });
  if ((await deleteButton.count()) > 0) {
    await deleteButton.first().click();
    const openDialog = page
      .getByRole('dialog', { name: /delete this task/i })
      .or(page.getByRole('dialog').filter({ hasText: /delete this task/i }))
      .filter({ visible: true });
    const deadline = Date.now() + 3_000;
    while (Date.now() < deadline) {
      if ((await openDialog.count()) > 0) {
        await openDialog.first().getByRole('button', { name: /^\s*delete\b/i }).click();
        await expect(taskRow(page, todo.title)).toHaveCount(0, { timeout: 15_000 });
        return 'screen';
      }
      if ((await taskRow(page, todo.title).count()) === 0) return 'screen';
      await page.waitForTimeout(150);
    }
  }
  const response = await request.delete(todoUrl(todo.id));
  expect(response.status(), 'DELETE /api/todos/:id').toBe(204);
  await reloadHome(page);
  return 'api';
}

/** Ticks (or unticks) a task with its row checkbox and waits until the stored record agrees. */
export async function toggleDoneOnScreen(page: Page, request: APIRequestContext, todo: TodoRecord, done: boolean): Promise<void> {
  const checkbox = doneCheckbox(page, todo.title);
  await expect(checkbox).toBeVisible();
  await checkbox.click();
  await expect
    .poll(async () => (await findTodoById(request, todo.id))?.done, {
      message: `the stored task is ${done ? 'done' : 'not done'}`,
      timeout: 10_000,
    })
    .toBe(done);
}

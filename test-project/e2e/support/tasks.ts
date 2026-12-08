// Helpers for the todo acceptance specs. They reach the app ONLY through the browser (page) and its HTTP API
// (request); nothing here imports from src/.
import { expect, type APIRequestContext, type Dialog, type Locator, type Page } from '@playwright/test';

/** A task as GET /api/tasks returns it (a copy of the app's TaskDto shape, never an import). */
export interface TaskDto {
  id: string;
  title: string;
  done: boolean;
  createdAt: string;
  updatedAt: string;
}

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';

/** A letter-only run tag such as "run-kqzpwe", so no fixture looks like a raw id. */
export function runTag(): string {
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += LETTERS.charAt(Math.floor(Math.random() * LETTERS.length));
  }
  return `run-${suffix}`;
}

/** A readable, unique task title: "<label> run-abcdef". */
export function uniqueTitle(label: string): string {
  return `${label} ${runTag()}`;
}

// ---------------------------------------------------------------------------------------------------------------
// HTTP API
// ---------------------------------------------------------------------------------------------------------------

export async function listTasks(request: APIRequestContext): Promise<TaskDto[]> {
  const res = await request.get('/api/tasks');
  expect(res.status()).toBe(200);
  const body: unknown = await res.json();
  expect(Array.isArray(body)).toBe(true);
  return body as TaskDto[];
}

/** The task with this exact title, or undefined. Never throws, so it is safe inside expect.poll. */
export async function tryFindTask(request: APIRequestContext, title: string): Promise<TaskDto | undefined> {
  try {
    const res = await request.get('/api/tasks');
    if (res.status() !== 200) return undefined;
    const body: unknown = await res.json();
    if (!Array.isArray(body)) return undefined;
    return (body as TaskDto[]).find((task: TaskDto) => task.title === title);
  } catch (error: unknown) {
    void error;
    return undefined;
  }
}

export async function createTask(request: APIRequestContext, title: string): Promise<TaskDto> {
  const res = await request.post('/api/tasks', { data: { title } });
  expect(res.status()).toBe(201);
  return (await res.json()) as TaskDto;
}

export async function renameTask(request: APIRequestContext, id: string, title: string): Promise<TaskDto> {
  const res = await request.patch(`/api/tasks/${id}`, { data: { title } });
  expect(res.status()).toBe(200);
  return (await res.json()) as TaskDto;
}

export async function setTaskDone(request: APIRequestContext, id: string, done: boolean): Promise<TaskDto> {
  const res = await request.put(`/api/tasks/${id}/done`, { data: { done } });
  expect(res.status()).toBe(200);
  return (await res.json()) as TaskDto;
}

/** Waits until the stored task with this title reports the given done state. */
export async function waitForStoredDone(request: APIRequestContext, title: string, done: boolean): Promise<void> {
  await expect
    .poll(async () => (await tryFindTask(request, title))?.done, { timeout: 15_000 })
    .toBe(done);
}

/** Best-effort cleanup of the tasks a spec created, by title. */
export async function removeTasksTitled(request: APIRequestContext, titles: readonly string[]): Promise<void> {
  if (titles.length === 0) return;
  try {
    const res = await request.get('/api/tasks');
    if (res.status() !== 200) return;
    const body: unknown = await res.json();
    if (!Array.isArray(body)) return;
    const wanted = new Set<string>(titles);
    for (const task of body as TaskDto[]) {
      if (wanted.has(task.title)) await request.delete(`/api/tasks/${task.id}`);
    }
  } catch (error: unknown) {
    void error;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// My Tasks screen (/)
// ---------------------------------------------------------------------------------------------------------------

/** The "New task" input of the add form. */
export function newTaskInput(page: Page): Locator {
  return page.locator('[name="new-task"]').filter({ visible: true });
}

/** Every visible task row. */
export function taskRows(page: Page): Locator {
  return page.locator('[data-vw-row]').filter({ visible: true });
}

/** The visible row showing this title. */
export function taskRow(page: Page, title: string): Locator {
  return taskRows(page).filter({ hasText: title });
}

/** Waits for the My Tasks screen to finish loading. */
export async function waitForMyTasks(page: Page): Promise<void> {
  await expect(page.getByTestId('home-loading')).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByTestId('home-error')).toHaveCount(0);
  await expect(newTaskInput(page)).toBeVisible();
}

/** Opens / and waits for the list. */
export async function openMyTasks(page: Page): Promise<void> {
  await page.goto('/');
  await waitForMyTasks(page);
}

/** Reloads the page and waits for the list again. */
export async function reloadMyTasks(page: Page): Promise<void> {
  await page.reload();
  await waitForMyTasks(page);
}

/** The zero-based position of the row showing this title among the visible rows, or -1. */
export async function rowPosition(page: Page, title: string): Promise<number> {
  const texts = await taskRows(page).allTextContents();
  return texts.findIndex((text: string) => text.includes(title));
}

/** Types a title into the add form and submits it with the "Add task" control. */
export async function addTaskViaUi(page: Page, title: string): Promise<void> {
  const input = newTaskInput(page);
  await input.fill(title);
  await page.locator('[data-vw-action="add-task"]').filter({ visible: true }).click();
  await expect(taskRow(page, title)).toHaveCount(1);
}

async function textboxWithValue(scope: Locator, value: string): Promise<Locator | null> {
  const boxes = scope
    .locator('input:not([type]), input[type="text"], textarea')
    .filter({ visible: true });
  const count = await boxes.count();
  for (let i = 0; i < count; i += 1) {
    const box = boxes.nth(i);
    if ((await box.getAttribute('name')) === 'new-task') continue;
    if ((await box.inputValue()) === value) return box;
  }
  return null;
}

async function waitForEditBox(page: Page, row: Locator, value: string): Promise<Locator> {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const inRow = await textboxWithValue(row, value);
    if (inRow !== null) return inRow;
    const anywhere = await textboxWithValue(page.locator('body'), value);
    if (anywhere !== null) return anywhere;
    await page.waitForTimeout(200);
  }
  throw new Error(`No edit input pre-filled with "${value}" appeared after pressing Edit.`);
}

/** Edits a task's title inline: Edit, change the pre-filled title, Save (or Enter). */
export async function editTaskViaUi(page: Page, oldTitle: string, newTitle: string): Promise<void> {
  const row = taskRow(page, oldTitle);
  await expect(row).toHaveCount(1);
  const rowIndex = await row.getAttribute('data-vw-row');
  const stableRow =
    rowIndex === null ? row : page.locator(`[data-vw-row="${rowIndex}"]`).filter({ visible: true });

  let input = await textboxWithValue(stableRow, oldTitle);
  if (input === null) {
    await stableRow.locator('[data-vw-action="edit"]').filter({ visible: true }).click();
    input = await waitForEditBox(page, stableRow, oldTitle);
  }
  await input.fill(newTitle);

  const save = stableRow.getByRole('button', { name: 'Save', exact: true });
  if ((await save.count()) > 0) {
    await save.click();
  } else {
    const edit = stableRow.locator('[data-vw-action="edit"]').filter({ visible: true });
    if ((await edit.count()) > 0) await edit.click();
    else await input.press('Enter');
  }
  await expect(taskRow(page, newTitle)).toHaveCount(1);
}

/** Deletes a task through its Delete button, confirming the in-app dialog (or a native confirm) when shown. */
export async function deleteTaskViaUi(page: Page, title: string): Promise<void> {
  const row = taskRow(page, title);
  await expect(row).toHaveCount(1);
  const acceptNative = (dialog: Dialog): void => {
    void dialog.accept();
  };
  page.on('dialog', acceptNative);
  try {
    await row.locator('[data-vw-action="delete"]').filter({ visible: true }).click();
    const confirm = page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true });
    await expect
      .poll(async () => (await row.count()) === 0 || (await confirm.isVisible()), { timeout: 10_000 })
      .toBe(true);
    if ((await row.count()) > 0 && (await confirm.isVisible())) {
      await confirm.click();
    }
    await expect(row).toHaveCount(0);
  } finally {
    page.off('dialog', acceptNative);
  }
}

/** The "mark as done" checkbox of a row. */
export function doneCheckbox(row: Locator): Locator {
  return row.getByRole('checkbox');
}

/** Whether the element showing this title (or one of its ancestors inside the row) is struck through. */
export async function titleIsStruckThrough(row: Locator, title: string): Promise<boolean> {
  return row.evaluate((rowEl: Element, wanted: string): boolean => {
    const candidates = Array.from(rowEl.querySelectorAll('*')).filter(
      (el: Element) =>
        (el.textContent ?? '').trim() === wanted &&
        Array.from(el.children).every((child: Element) => (child.textContent ?? '').trim() !== wanted),
    );
    const holder = candidates[0];
    if (holder === undefined) return false;
    for (let el: Element | null = holder; el !== null; el = el.parentElement) {
      if (getComputedStyle(el).textDecorationLine.includes('line-through')) return true;
      if (el === rowEl) break;
    }
    return false;
  }, title);
}

// My Tasks screen behaviour: the add form, blank-title refusal, newest-first order and the remaining count.
import { test, expect } from '@playwright/test';
import { captureFeature, settle } from '../support/capture';
import {
  HOME_ROUTE,
  TaskTracker,
  addTaskButton,
  addTaskThroughForm,
  listTodos,
  newTaskField,
  openHome,
  remainingLabel,
  showRoute,
  storedTodoTitled,
  taskRows,
  toggleDoneOnScreen,
  uniqueTitle,
  type TodoRecord,
} from '../support/todos';

const SLUG = 'my-tasks-screen-behaviour';
const tracker = new TaskTracker();

test.describe('@feature:my-tasks-screen-behaviour My Tasks screen', () => {
  test.afterEach(async ({ page }) => {
    await showRoute(page, HOME_ROUTE);
    await settle(page);
    await captureFeature(page, SLUG);
  });

  test.afterEach(async ({ request }) => {
    await tracker.clear(request);
  });

  test('adding a task puts it at the top of the list and clears the field', async ({ page, request }) => {
    await openHome(page);
    const title = uniqueTitle('Screen added task');
    await addTaskThroughForm(page, title);
    tracker.track((await storedTodoTitled(request, title)).id);

    await expect(taskRows(page).first()).toContainText(title);
    await expect(newTaskField(page)).toHaveValue('');
  });

  test('a blank title is refused with an inline message and creates nothing', async ({ page, request }) => {
    await openHome(page);
    const before = (await listTodos(request)).length;

    await newTaskField(page).fill('    ');
    await addTaskButton(page).click();

    const message = page
      .locator('[data-testid="field-error-new-task"], [data-testid="home-notice"]')
      .filter({ visible: true })
      .first();
    await expect(message).toBeVisible();
    await expect(message).not.toHaveText(/^\s*$/);
    expect((await listTodos(request)).length).toBe(before);
  });

  test('tasks are listed newest first', async ({ page, request }) => {
    await openHome(page);
    const older = uniqueTitle('Earlier errand');
    const newer = uniqueTitle('Later errand');
    await addTaskThroughForm(page, older);
    tracker.track((await storedTodoTitled(request, older)).id);
    await addTaskThroughForm(page, newer);
    tracker.track((await storedTodoTitled(request, newer)).id);

    const texts = await taskRows(page).allTextContents();
    const olderIndex = texts.findIndex((text: string) => text.includes(older));
    const newerIndex = texts.findIndex((text: string) => text.includes(newer));
    expect(olderIndex).toBeGreaterThanOrEqual(0);
    expect(newerIndex).toBeGreaterThanOrEqual(0);
    expect(newerIndex).toBeLessThan(olderIndex);
  });

  test('the remaining count follows every add and toggle', async ({ page, request }) => {
    await openHome(page);
    const notDone = (await listTodos(request)).filter((todo: TodoRecord) => !todo.done).length;
    await expect(page.getByText(remainingLabel(notDone), { exact: true }).filter({ visible: true }).first()).toBeVisible();

    const title = uniqueTitle('Counted task');
    await addTaskThroughForm(page, title);
    const stored = await storedTodoTitled(request, title);
    tracker.track(stored.id);
    await expect(page.getByText(remainingLabel(notDone + 1), { exact: true }).filter({ visible: true }).first()).toBeVisible();

    await toggleDoneOnScreen(page, request, stored, true);
    await expect(page.getByText(remainingLabel(notDone), { exact: true }).filter({ visible: true }).first()).toBeVisible();
  });
});

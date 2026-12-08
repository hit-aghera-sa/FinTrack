import { test, expect } from '@playwright/test';
import { captureFeature } from '../support/capture';
import {
  createTask,
  doneCheckbox,
  openMyTasks,
  reloadMyTasks,
  removeTasksTitled,
  setTaskDone,
  taskRow,
  titleIsStruckThrough,
  tryFindTask,
  uniqueTitle,
  waitForStoredDone,
} from '../support/tasks';

const SLUG = 'task-done-status-api';
const created: string[] = [];

test.describe('@feature:task-done-status-api PUT /api/tasks/:id/done', () => {
  test.afterEach(async ({ page, request }) => {
    if (page.url().startsWith('http')) await captureFeature(page, SLUG);
    await removeTasksTitled(request, created.splice(0));
  });

  test('marks a task done and back to not done', async ({ request }) => {
    const title = uniqueTitle('Done through API');
    created.push(title);
    const task = await createTask(request, title);

    const done = await setTaskDone(request, task.id, true);
    expect(done.done).toBe(true);
    expect(done.title).toBe(title);
    expect((await tryFindTask(request, title))?.done).toBe(true);

    const undone = await setTaskDone(request, task.id, false);
    expect(undone.done).toBe(false);
    expect((await tryFindTask(request, title))?.done).toBe(false);
  });

  test('ticking on the screen keeps the task visible struck through and survives a reload', async ({ page, request }) => {
    const title = uniqueTitle('Ticked on screen');
    created.push(title);
    await createTask(request, title);
    await openMyTasks(page);
    const row = taskRow(page, title);

    await doneCheckbox(row).click();
    await expect(doneCheckbox(row)).toBeChecked();
    await expect.poll(async () => titleIsStruckThrough(row, title)).toBe(true);
    await waitForStoredDone(request, title, true);

    await reloadMyTasks(page);
    await expect(row).toBeVisible();
    await expect(doneCheckbox(row)).toBeChecked();
    await expect.poll(async () => titleIsStruckThrough(row, title)).toBe(true);

    await doneCheckbox(row).click();
    await expect(doneCheckbox(row)).not.toBeChecked();
    await waitForStoredDone(request, title, false);
    await reloadMyTasks(page);
    await expect(doneCheckbox(row)).not.toBeChecked();
    await expect.poll(async () => titleIsStruckThrough(row, title)).toBe(false);
  });
});

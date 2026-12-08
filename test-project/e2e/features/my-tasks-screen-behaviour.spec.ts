import { test, expect } from '@playwright/test';
import { captureFeature } from '../support/capture';
import {
  addTaskViaUi,
  createTask,
  deleteTaskViaUi,
  doneCheckbox,
  editTaskViaUi,
  openMyTasks,
  reloadMyTasks,
  removeTasksTitled,
  rowPosition,
  taskRow,
  titleIsStruckThrough,
  tryFindTask,
  uniqueTitle,
  waitForStoredDone,
} from '../support/tasks';

const SLUG = 'my-tasks-screen-behaviour';
const created: string[] = [];

test.describe('@feature:my-tasks-screen-behaviour My Tasks screen at /', () => {
  test.afterEach(async ({ page, request }) => {
    if (page.url().startsWith('http')) await captureFeature(page, SLUG);
    await removeTasksTitled(request, created.splice(0));
  });

  test('opening / shows the task list', async ({ page, request }) => {
    const title = uniqueTitle('View check');
    created.push(title);
    await createTask(request, title);
    await openMyTasks(page);
    await expect(taskRow(page, title)).toBeVisible();
  });

  test('entering a title and submitting adds the task to the list', async ({ page }) => {
    const title = uniqueTitle('Add check');
    created.push(title);
    await openMyTasks(page);
    await addTaskViaUi(page, title);
    await expect(taskRow(page, title)).toBeVisible();
  });

  test('changing a task title shows the new title in place', async ({ page, request }) => {
    const first = uniqueTitle('Edit before');
    const target = uniqueTitle('Edit source');
    const renamed = uniqueTitle('Renamed target');
    created.push(first, target, renamed);
    await createTask(request, first);
    await createTask(request, target);
    await openMyTasks(page);
    const before = await rowPosition(page, target);
    expect(before).toBeGreaterThanOrEqual(0);
    await editTaskViaUi(page, target, renamed);
    await expect(taskRow(page, target)).toHaveCount(0);
    expect(await rowPosition(page, renamed)).toBe(before);
  });

  test('removing a task takes it off the list', async ({ page, request }) => {
    const title = uniqueTitle('Delete check');
    created.push(title);
    await createTask(request, title);
    await openMyTasks(page);
    await deleteTaskViaUi(page, title);
    await expect(taskRow(page, title)).toHaveCount(0);
  });

  test('@clarification:CL-4 add, edit, delete and view all work and survive a reload', async ({ page, request }) => {
    const kept = uniqueTitle('Kept task');
    const toEdit = uniqueTitle('Draft wording');
    const edited = uniqueTitle('Final wording');
    const toDelete = uniqueTitle('Throwaway task');
    created.push(kept, toEdit, edited, toDelete);

    await openMyTasks(page);
    await addTaskViaUi(page, kept);
    await addTaskViaUi(page, toEdit);
    await addTaskViaUi(page, toDelete);
    await editTaskViaUi(page, toEdit, edited);
    await deleteTaskViaUi(page, toDelete);

    await expect.poll(async () => (await tryFindTask(request, edited))?.title).toBe(edited);
    await expect.poll(async () => (await tryFindTask(request, toDelete)) === undefined).toBe(true);

    await reloadMyTasks(page);
    await expect(taskRow(page, kept)).toBeVisible();
    await expect(taskRow(page, edited)).toBeVisible();
    await expect(taskRow(page, toEdit)).toHaveCount(0);
    await expect(taskRow(page, toDelete)).toHaveCount(0);
    expect(await rowPosition(page, kept)).toBeLessThan(await rowPosition(page, edited));
  });

  test('@clarification:CL-5 a ticked task stays visible struck through, survives a reload, and unticking restores it', async ({ page, request }) => {
    const title = uniqueTitle('Tick check');
    created.push(title);
    await createTask(request, title);
    await openMyTasks(page);

    const row = taskRow(page, title);
    await expect(doneCheckbox(row)).not.toBeChecked();
    await doneCheckbox(row).click();
    await expect(doneCheckbox(row)).toBeChecked();
    await expect(row).toBeVisible();
    await expect.poll(async () => titleIsStruckThrough(row, title)).toBe(true);
    await waitForStoredDone(request, title, true);

    await reloadMyTasks(page);
    await expect(row).toBeVisible();
    await expect(doneCheckbox(row)).toBeChecked();
    await expect.poll(async () => titleIsStruckThrough(row, title)).toBe(true);

    await doneCheckbox(row).click();
    await expect(doneCheckbox(row)).not.toBeChecked();
    await expect.poll(async () => titleIsStruckThrough(row, title)).toBe(false);
    await waitForStoredDone(request, title, false);

    await reloadMyTasks(page);
    await expect(doneCheckbox(row)).not.toBeChecked();
    await expect.poll(async () => titleIsStruckThrough(row, title)).toBe(false);
  });
});

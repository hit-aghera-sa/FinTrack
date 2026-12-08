import { test, expect } from '@playwright/test';
import { captureFeature } from '../support/capture';
import {
  addTaskViaUi,
  createTask,
  openMyTasks,
  reloadMyTasks,
  removeTasksTitled,
  taskRow,
  tryFindTask,
  uniqueTitle,
} from '../support/tasks';

const SLUG = 'task-data-layer-shared-task-models';
const created: string[] = [];

test.describe('@feature:task-data-layer-shared-task-models stored tasks', () => {
  test.afterEach(async ({ page, request }) => {
    if (page.url().startsWith('http')) await captureFeature(page, SLUG);
    await removeTasksTitled(request, created.splice(0));
  });

  test('a task added on the screen is stored and still there after a reload', async ({ page, request }) => {
    const title = uniqueTitle('Stored task');
    created.push(title);
    await openMyTasks(page);
    await addTaskViaUi(page, title);
    await expect.poll(async () => (await tryFindTask(request, title))?.done).toBe(false);

    await reloadMyTasks(page);
    await expect(taskRow(page, title)).toBeVisible();
  });

  test('@clarification:CL-2 a task holds only its title and done state', async ({ page, request }) => {
    const title = uniqueTitle('Title only');
    created.push(title);
    const task = await createTask(request, title);
    expect(Object.keys(task).sort()).toEqual(['createdAt', 'done', 'id', 'title', 'updatedAt']);

    await openMyTasks(page);
    const main = page.locator('#app-pages');
    await expect(main.locator('textarea').filter({ visible: true })).toHaveCount(0);
    await expect(main.locator('select').filter({ visible: true })).toHaveCount(0);
    await expect(main.locator('input[type="date"], input[type="datetime-local"]').filter({ visible: true })).toHaveCount(0);
    await expect(taskRow(page, title)).toBeVisible();
  });
});

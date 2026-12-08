import { test, expect } from '@playwright/test';
import { captureFeature } from '../support/capture';
import {
  createTask,
  listTasks,
  openMyTasks,
  removeTasksTitled,
  rowPosition,
  taskRow,
  uniqueTitle,
  type TaskDto,
} from '../support/tasks';

const SLUG = 'task-listing-api';
const created: string[] = [];

test.describe('@feature:task-listing-api GET /api/tasks', () => {
  test.afterEach(async ({ page, request }) => {
    if (page.url().startsWith('http')) await captureFeature(page, SLUG);
    await removeTasksTitled(request, created.splice(0));
  });

  test('lists every task in creation order and the screen shows them', async ({ page, request }) => {
    const older = uniqueTitle('Listed first');
    const newer = uniqueTitle('Listed second');
    created.push(older, newer);
    await createTask(request, older);
    await createTask(request, newer);

    const tasks = await listTasks(request);
    const titles = tasks.map((task: TaskDto) => task.title);
    expect(titles).toContain(older);
    expect(titles).toContain(newer);
    expect(titles.indexOf(older)).toBeLessThan(titles.indexOf(newer));

    await openMyTasks(page);
    await expect(taskRow(page, older)).toBeVisible();
    await expect(taskRow(page, newer)).toBeVisible();
    expect(await rowPosition(page, older)).toBeLessThan(await rowPosition(page, newer));
  });

  test('@clarification:CL-1 everyone who opens the app sees the one shared list', async ({ page, browser, baseURL }) => {
    const title = uniqueTitle('Shared list');
    created.push(title);
    await openMyTasks(page);

    const other = await browser.newContext({ baseURL });
    try {
      const otherPage = await other.newPage();
      await createTask(otherPage.request, title);
      await openMyTasks(otherPage);
      await expect(taskRow(otherPage, title)).toBeVisible();
    } finally {
      await other.close();
    }

    await page.reload();
    await openMyTasks(page);
    await expect(taskRow(page, title)).toBeVisible();
  });
});

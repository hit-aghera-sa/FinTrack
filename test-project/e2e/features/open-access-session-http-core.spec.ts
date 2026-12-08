import { test, expect } from '@playwright/test';
import { captureFeature } from '../support/capture';
import {
  addTaskViaUi,
  openMyTasks,
  removeTasksTitled,
  taskRow,
  tryFindTask,
  uniqueTitle,
} from '../support/tasks';

const SLUG = 'open-access-session-http-core';
const created: string[] = [];

test.describe('@feature:open-access-session-http-core open access', () => {
  test.afterEach(async ({ page, request }) => {
    if (page.url().startsWith('http')) await captureFeature(page, SLUG);
    await removeTasksTitled(request, created.splice(0));
  });

  test('@clarification:CL-3 anyone can open the app and add a task without signing in', async ({ page, request }) => {
    const title = uniqueTitle('No login needed');
    created.push(title);
    await openMyTasks(page);
    expect(new URL(page.url()).pathname).toBe('/');
    await expect(page.getByRole('textbox', { name: /password/i })).toHaveCount(0);

    await addTaskViaUi(page, title);
    await expect(taskRow(page, title)).toBeVisible();
    await expect.poll(async () => (await tryFindTask(request, title))?.title).toBe(title);
  });
});

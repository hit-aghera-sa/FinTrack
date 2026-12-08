import { test, expect } from '@playwright/test';
import { captureFeature } from '../support/capture';
import { createTask, removeTasksTitled, uniqueTitle } from '../support/tasks';

const SLUG = 'task-progress-summary-page';
const created: string[] = [];

test.describe('@feature:task-progress-summary-page /summary', () => {
  test.afterEach(async ({ page, request }) => {
    if (page.url().startsWith('http')) await captureFeature(page, SLUG);
    await removeTasksTitled(request, created.splice(0));
  });

  test('the summary page opens and shows the task progress', async ({ page, request }) => {
    const title = uniqueTitle('Summary input');
    created.push(title);
    await createTask(request, title);

    await page.goto('/summary');
    await expect(page.getByTestId('open-access-session-http-core-page')).toHaveCount(1, { timeout: 30_000 });
    expect(new URL(page.url()).pathname).toBe('/summary');
    const root = page.locator('#app-pages').filter({ visible: true });
    await expect(root).toBeVisible({ timeout: 30_000 });
    await expect(root).toContainText(/\d/, { timeout: 30_000 });
  });
});

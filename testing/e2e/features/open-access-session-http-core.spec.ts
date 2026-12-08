// Open-access session & HTTP core: no sign-in anywhere, and one shared list for whoever opens the app.
import { test, expect } from '@playwright/test';
import { captureFeature, settle } from '../support/capture';
import {
  HOME_ROUTE,
  TODOS_API,
  TaskTracker,
  addTaskThroughForm,
  openHome,
  readTodo,
  showRoute,
  storedTodoTitled,
  taskRow,
  uniqueTitle,
  waitForHomeReady,
} from '../support/todos';

const SLUG = 'open-access-session-http-core';
const tracker = new TaskTracker();

test.describe('@feature:open-access-session-http-core open access', () => {
  test.afterEach(async ({ page }) => {
    await showRoute(page, HOME_ROUTE);
    await settle(page);
    await captureFeature(page, SLUG);
  });

  test.afterEach(async ({ request }) => {
    await tracker.clear(request);
  });

  test('@clarification:CL-3 anyone can open My Tasks and change the list without signing in', async ({ page, request }) => {
    await page.context().clearCookies();
    await page.goto(HOME_ROUTE);
    await expect(page.getByTestId('open-access-session-http-core-page')).toBeAttached({ timeout: 30_000 });
    await waitForHomeReady(page);

    expect(new URL(page.url()).pathname).toBe(HOME_ROUTE);
    await expect(page.locator('input[type="password"]').filter({ visible: true })).toHaveCount(0);

    const title = uniqueTitle('Open access task');
    await addTaskThroughForm(page, title);
    const stored = await storedTodoTitled(request, title);
    tracker.track(stored.id);

    const list = await request.get(TODOS_API);
    expect(list.status()).toBe(200);
    const created = await request.post(TODOS_API, { data: { title: uniqueTitle('No login task') } });
    expect(created.status()).toBe(201);
    tracker.track((await readTodo(created)).id);
  });

  test('@clarification:CL-1 there is one shared list: a task added by one visitor is seen by another', async ({ browser, baseURL, request }) => {
    const firstContext = await browser.newContext({ baseURL });
    const secondContext = await browser.newContext({ baseURL });
    try {
      const firstPage = await firstContext.newPage();
      await openHome(firstPage);
      const title = uniqueTitle('Shared list task');
      await addTaskThroughForm(firstPage, title);
      const stored = await storedTodoTitled(request, title);
      tracker.track(stored.id);

      const secondPage = await secondContext.newPage();
      await openHome(secondPage);
      await expect(taskRow(secondPage, title)).toBeVisible();
    } finally {
      await firstContext.close();
      await secondContext.close();
    }
  });
});

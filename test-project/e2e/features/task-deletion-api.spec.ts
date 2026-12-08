import { test, expect } from '@playwright/test';
import { captureFeature } from '../support/capture';
import {
  createTask,
  deleteTaskViaUi,
  listTasks,
  openMyTasks,
  reloadMyTasks,
  removeTasksTitled,
  taskRow,
  tryFindTask,
  uniqueTitle,
  type TaskDto,
} from '../support/tasks';

const SLUG = 'task-deletion-api';
const created: string[] = [];

test.describe('@feature:task-deletion-api DELETE /api/tasks/:id', () => {
  test.afterEach(async ({ page, request }) => {
    if (page.url().startsWith('http')) await captureFeature(page, SLUG);
    await removeTasksTitled(request, created.splice(0));
  });

  test('deletes a task permanently', async ({ request }) => {
    const title = uniqueTitle('Removed through API');
    created.push(title);
    const task = await createTask(request, title);
    const res = await request.delete(`/api/tasks/${task.id}`);
    expect(res.status()).toBe(204);
    const ids = (await listTasks(request)).map((t: TaskDto) => t.id);
    expect(ids).not.toContain(task.id);
  });

  test('removing on the screen takes the task off the list, also after a reload', async ({ page, request }) => {
    const title = uniqueTitle('Removed on screen');
    created.push(title);
    await createTask(request, title);
    await openMyTasks(page);
    await deleteTaskViaUi(page, title);

    await expect.poll(async () => (await tryFindTask(request, title)) === undefined).toBe(true);
    await reloadMyTasks(page);
    await expect(taskRow(page, title)).toHaveCount(0);
  });
});

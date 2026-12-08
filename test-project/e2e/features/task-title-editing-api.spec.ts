import { test, expect } from '@playwright/test';
import { captureFeature } from '../support/capture';
import {
  createTask,
  editTaskViaUi,
  listTasks,
  openMyTasks,
  reloadMyTasks,
  removeTasksTitled,
  renameTask,
  rowPosition,
  setTaskDone,
  taskRow,
  uniqueTitle,
  type TaskDto,
} from '../support/tasks';

const SLUG = 'task-title-editing-api';
const created: string[] = [];

test.describe('@feature:task-title-editing-api PATCH /api/tasks/:id', () => {
  test.afterEach(async ({ page, request }) => {
    if (page.url().startsWith('http')) await captureFeature(page, SLUG);
    await removeTasksTitled(request, created.splice(0));
  });

  test('renames a task and keeps its position and done state', async ({ request }) => {
    const original = uniqueTitle('Original wording');
    const renamed = uniqueTitle('Better wording');
    const after = uniqueTitle('Next in line');
    created.push(original, renamed, after);
    const task = await createTask(request, original);
    await createTask(request, after);
    await setTaskDone(request, task.id, true);

    const updated = await renameTask(request, task.id, renamed);
    expect(updated.id).toBe(task.id);
    expect(updated.title).toBe(renamed);
    expect(updated.done).toBe(true);

    const titles = (await listTasks(request)).map((t: TaskDto) => t.title);
    expect(titles).not.toContain(original);
    expect(titles.indexOf(renamed)).toBeLessThan(titles.indexOf(after));
  });

  test('editing on the screen shows the new title in place, also after a reload', async ({ page, request }) => {
    const original = uniqueTitle('Screen draft');
    const renamed = uniqueTitle('Screen final');
    created.push(original, renamed);
    await createTask(request, original);
    await openMyTasks(page);
    const position = await rowPosition(page, original);

    await editTaskViaUi(page, original, renamed);
    expect(await rowPosition(page, renamed)).toBe(position);

    await expect.poll(async () => (await listTasks(request)).some((t: TaskDto) => t.title === renamed)).toBe(true);
    await reloadMyTasks(page);
    await expect(taskRow(page, renamed)).toBeVisible();
    await expect(taskRow(page, original)).toHaveCount(0);
    expect(await rowPosition(page, renamed)).toBe(position);
  });
});

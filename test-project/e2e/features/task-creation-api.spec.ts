import { test, expect } from '@playwright/test';
import { captureFeature } from '../support/capture';
import {
  addTaskViaUi,
  createTask,
  listTasks,
  newTaskInput,
  openMyTasks,
  reloadMyTasks,
  removeTasksTitled,
  taskRow,
  taskRows,
  uniqueTitle,
  type TaskDto,
} from '../support/tasks';

const SLUG = 'task-creation-api';
const created: string[] = [];

test.describe('@feature:task-creation-api POST /api/tasks', () => {
  test.afterEach(async ({ page, request }) => {
    if (page.url().startsWith('http')) await captureFeature(page, SLUG);
    await removeTasksTitled(request, created.splice(0));
  });

  test('creates a not-done task with the trimmed title at the end of the list', async ({ request }) => {
    const title = uniqueTitle('Created through API');
    created.push(title);
    const task = await createTask(request, `   ${title}   `);
    expect(task.title).toBe(title);
    expect(task.done).toBe(false);
    expect(typeof task.id).toBe('string');
    expect(task.id.length).toBeGreaterThan(0);

    const tasks = await listTasks(request);
    expect(tasks.map((t: TaskDto) => t.title).at(-1)).toBe(title);
  });

  test('adding on the screen appends the task, clears the input and keeps it after a reload', async ({ page }) => {
    const title = uniqueTitle('Added on screen');
    created.push(title);
    await openMyTasks(page);
    await addTaskViaUi(page, title);
    await expect(newTaskInput(page)).toHaveValue('');
    await expect(taskRows(page).last()).toContainText(title);

    await reloadMyTasks(page);
    await expect(taskRow(page, title)).toBeVisible();
  });
});

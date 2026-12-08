// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../core/http.js';
import type { TaskDto } from '../../models/task.js';
import { createTaskListView } from './task-list-view.js';
import { TASK_GONE_MESSAGE, UPDATE_FAILED_MESSAGE } from './task-messages.js';

const FERNS: TaskDto = { id: 'task-ferns', title: 'Water the ferns', done: false, createdAt: '2025-01-02T09:00:00.000Z' };
const ROSES: TaskDto = { id: 'task-roses', title: 'Prune the roses', done: true, createdAt: '2025-01-02T10:00:00.000Z' };

const setDone = vi.fn(async (id: string, done: boolean): Promise<TaskDto> => ({ ...FERNS, id, done }));
const client = {
  list: vi.fn(async (): Promise<TaskDto[]> => []),
  create: vi.fn(async (title: string): Promise<TaskDto> => ({ ...FERNS, title })),
  updateTitle: vi.fn(async (id: string, title: string): Promise<TaskDto> => ({ ...FERNS, id, title })),
  setDone,
  remove: vi.fn(async (_id: string): Promise<void> => undefined),
};
const view = createTaskListView(client);

function rowHtml(task: TaskDto, index: number): string {
  return (
    `<li data-vw-row="${index}" data-vw-list="list1" data-vw-fields="" class="task" data-id="5">` +
    `<input name="mark-water-the-plants-as-done" type="checkbox" data-act="toggle" aria-label="Mark 'Water the plants' as done">` +
    `<span class="title">${task.title}</span>` +
    '<div class="actions"><button type="button" data-act="edit">Edit</button><button type="button" data-act="delete">Delete</button></div>' +
    '</li>'
  );
}

function screenHtml(tasks: readonly TaskDto[]): string {
  return (
    '<section data-screen="/"><h1>My Tasks</h1><input id="new-task" name="new-task">' +
    '<div class="count"><span id="counter">3 tasks left to do</span><span class="badge" id="total-badge">5 total</span></div>' +
    '<div class="card"><ul class="list" id="task-list">' +
    '<li data-vw-fields="" class="task done" data-id="1"><input type="checkbox" data-act="toggle" checked><span class="title">Sample</span></li>' +
    tasks.map((task: TaskDto, index: number) => rowHtml(task, index)).join('') +
    '</ul><div class="empty hidden" id="empty">No tasks yet — add your first one above.</div></div></section>'
  );
}

function query(selector: string): Element {
  const node = document.querySelector(selector);
  if (node === null) {
    throw new Error(`Missing ${selector}`);
  }
  return node;
}

function checkbox(index: number): HTMLInputElement {
  const box = query(`li[data-vw-row="${index}"] input`);
  if (!(box instanceof HTMLInputElement)) {
    throw new Error('Not a checkbox');
  }
  return box;
}

async function render(tasks: readonly TaskDto[]): Promise<void> {
  view.present(tasks);
  document.body.innerHTML = screenHtml(tasks);
  await vi.waitFor(() => {
    expect(query('li:not([data-vw-row])').classList.contains('hidden')).toBe(true);
  });
}

function tick(index: number, checked: boolean): void {
  const box = checkbox(index);
  box.checked = checked;
  box.dispatchEvent(new Event('change', { bubbles: true }));
}

beforeEach(() => {
  document.body.innerHTML = '';
  setDone.mockClear();
});

describe('task list view', () => {
  it('shows the real tasks, their done state and the counter', async () => {
    await render([FERNS, ROSES]);
    expect(query('#counter').textContent).toBe('1 task left to do');
    expect(query('#total-badge').textContent).toBe('2 total');
    expect(checkbox(0).checked).toBe(false);
    expect(checkbox(0).getAttribute('aria-label')).toBe("Mark 'Water the ferns' as done");
    expect(checkbox(1).checked).toBe(true);
    expect(query('li[data-vw-row="1"]').classList.contains('done')).toBe(true);
    expect(query('#empty').classList.contains('hidden')).toBe(true);
  });

  it('shows the empty message when there are no tasks', async () => {
    await render([]);
    expect(query('#empty').classList.contains('hidden')).toBe(false);
    expect(query('#counter').textContent).toBe('0 tasks left to do');
  });

  it('saves a tick and strikes the task through once the server confirms', async () => {
    await render([FERNS, ROSES]);
    setDone.mockResolvedValueOnce({ ...FERNS, done: true });
    tick(0, true);
    await vi.waitFor(() => {
      expect(query('li[data-vw-row="0"]').classList.contains('done')).toBe(true);
    });
    expect(setDone).toHaveBeenCalledWith('task-ferns', true);
    expect(query('#counter').textContent).toBe('0 tasks left to do');
    expect(checkbox(0).disabled).toBe(false);
  });

  it('puts the checkbox back and says so when the update fails', async () => {
    await render([FERNS, ROSES]);
    setDone.mockRejectedValueOnce(new ApiError(500, 'Something went wrong. Please try again.'));
    tick(0, true);
    await vi.waitFor(() => {
      expect(query('li[data-vw-row="0"]').textContent).toContain(UPDATE_FAILED_MESSAGE);
    });
    expect(checkbox(0).checked).toBe(false);
    expect(query('li[data-vw-row="0"]').classList.contains('done')).toBe(false);
  });

  it('pressing Enter in the New task input presses "Add task"', async () => {
    await render([FERNS]);
    const screen = query('section[data-screen="/"]');
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('data-vw-action', 'add-task');
    const clicked = vi.fn();
    button.addEventListener('click', clicked);
    screen.appendChild(button);
    const input = query('#new-task');
    const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    input.dispatchEvent(event);
    expect(clicked).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
  });

  it('removes a task that no longer exists', async () => {
    await render([FERNS, ROSES]);
    setDone.mockRejectedValueOnce(new ApiError(404, 'Task not found'));
    tick(0, true);
    await vi.waitFor(() => {
      expect(query('li[data-vw-row="0"]').classList.contains('hidden')).toBe(true);
    });
    expect(query('[data-vw-task-message]').textContent).toBe(TASK_GONE_MESSAGE);
    expect(query('#total-badge').textContent).toBe('1 total');
  });
});

import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../core/http.js';
import { TASK_TITLE_BLANK_MESSAGE } from '../../models/task.js';
import type { TaskDto } from '../../models/task.js';
import type { ScreenContext } from '../../screen-kit.js';
import { NEW_TASK_FIELD, createHomeBehaviour, homeDataFor } from './HomeBehaviour.js';
import type { EditOutcome, EditTitleRequest, EditTitleResult } from './task-dialogs.js';
import {
  DELETE_FAILED_MESSAGE,
  LOAD_FAILED_MESSAGE,
  SAVE_FAILED_MESSAGE,
  TASK_GONE_MESSAGE,
} from './task-messages.js';

const CTX: ScreenContext = { params: {}, query: {}, path: '/' };
const FERNS: TaskDto = { id: 'task-ferns', title: 'Water the ferns', done: false, createdAt: '2025-01-02T09:00:00.000Z' };
const ROSES: TaskDto = { id: 'task-roses', title: 'Prune the roses', done: true, createdAt: '2025-01-02T10:00:00.000Z' };

function setup(seed: TaskDto[] = [FERNS, ROSES]) {
  const client = {
    list: vi.fn(async (): Promise<TaskDto[]> => seed),
    create: vi.fn(async (title: string): Promise<TaskDto> => ({ ...FERNS, id: 'task-new', title })),
    updateTitle: vi.fn(async (id: string, title: string): Promise<TaskDto> => ({ ...FERNS, id, title })),
    setDone: vi.fn(async (id: string, done: boolean): Promise<TaskDto> => ({ ...FERNS, id, done })),
    remove: vi.fn(async (_id: string): Promise<void> => undefined),
  };
  const view = {
    present: vi.fn((_tasks: readonly TaskDto[]): void => undefined),
    focusNewTaskAfterRender: vi.fn((): void => undefined),
    focusDeleteButton: vi.fn((_rowIndex: number): void => undefined),
  };
  const editTitle = vi.fn(async (_request: EditTitleRequest): Promise<EditTitleResult> => 'cancelled');
  const confirmDelete = vi.fn(async (_title: string): Promise<boolean> => false);
  const behaviour = createHomeBehaviour({ client, view, editTitle, confirmDelete });
  return { client, view, editTitle, confirmDelete, behaviour };
}

const ROSES_ROW = { list: 'list1', rowIndex: 1, row: { v: 0, title: ROSES.title, id: ROSES.id }, values: {} };

describe('homeDataFor', () => {
  it('counts open tasks and shows every task in creation order', () => {
    const data = homeDataFor([FERNS, ROSES]);
    expect(data.text?.countSpan).toBe('1 task left to do');
    expect(data.text?.badge).toBe('2 total');
    expect(data.list1?.map((row) => row.title)).toEqual(['Water the ferns', 'Prune the roses']);
    expect(data.list1?.map((row) => row.v)).toEqual([1, 0]);
  });

  it('says 0 tasks left to do for an empty list', () => {
    const data = homeDataFor([]);
    expect(data.text?.countSpan).toBe('0 tasks left to do');
    expect(data.list1).toEqual([]);
  });
});

describe('My Tasks behaviour', () => {
  it('loads the tasks and hands them to the list view', async () => {
    const { behaviour, view } = setup();
    const data = await behaviour.load(CTX);
    expect(view.present).toHaveBeenCalledWith([FERNS, ROSES]);
    expect(data.text?.countSpan).toBe('1 task left to do');
  });

  it('says the tasks could not be loaded when the request fails', async () => {
    const { behaviour, client } = setup();
    client.list.mockRejectedValueOnce(new ApiError(500, 'Something went wrong. Please try again.'));
    await expect(behaviour.load(CTX)).rejects.toThrow(LOAD_FAILED_MESSAGE);
  });

  it('blocks a blank title without calling the server', async () => {
    const { behaviour, client } = setup();
    const result = await behaviour.act('add-task', { values: { [NEW_TASK_FIELD]: '   ' } }, CTX);
    expect(result).toEqual({ fieldErrors: { [NEW_TASK_FIELD]: TASK_TITLE_BLANK_MESSAGE } });
    expect(client.create).not.toHaveBeenCalled();
  });

  it('adds a trimmed task, reloads and keeps focus in the input', async () => {
    const { behaviour, client, view } = setup();
    const result = await behaviour.act('add-task', { values: { [NEW_TASK_FIELD]: '  Call Priya about lunch  ' } }, CTX);
    expect(client.create).toHaveBeenCalledWith('Call Priya about lunch');
    expect(result).toEqual({ reload: true });
    expect(view.focusNewTaskAfterRender).toHaveBeenCalled();
  });

  it('keeps the typed text and says the save failed', async () => {
    const { behaviour, client } = setup();
    client.create.mockRejectedValueOnce(new ApiError(500, 'Something went wrong. Please try again.'));
    const result = await behaviour.act('add-task', { values: { [NEW_TASK_FIELD]: 'Call Priya about lunch' } }, CTX);
    expect(result).toEqual({ fieldErrors: { [NEW_TASK_FIELD]: SAVE_FAILED_MESSAGE } });
  });

  it('saves an edited title and reloads the list', async () => {
    const { behaviour, client, editTitle } = setup();
    editTitle.mockImplementationOnce(async (request: EditTitleRequest): Promise<EditTitleResult> => {
      expect(request.current).toBe('Prune the roses');
      const outcome: EditOutcome = await request.save('  Prune the climbing roses  ');
      return outcome.kind === 'saved' ? 'saved' : 'cancelled';
    });
    const result = await behaviour.act('edit', ROSES_ROW, CTX);
    expect(client.updateTitle).toHaveBeenCalledWith('task-roses', 'Prune the climbing roses');
    expect(result).toEqual({ reload: true });
  });

  it('keeps the editor open on a blank title and changes nothing on cancel', async () => {
    const { behaviour, client, editTitle } = setup();
    let blank: EditOutcome | null = null;
    editTitle.mockImplementationOnce(async (request: EditTitleRequest): Promise<EditTitleResult> => {
      blank = await request.save('   ');
      return 'cancelled';
    });
    const result = await behaviour.act('edit', ROSES_ROW, CTX);
    expect(blank).toEqual({ kind: 'error', message: TASK_TITLE_BLANK_MESSAGE });
    expect(client.updateTitle).not.toHaveBeenCalled();
    expect(result).toEqual({});
  });

  it('says a task edited elsewhere no longer exists', async () => {
    const { behaviour, client, editTitle } = setup();
    client.updateTitle.mockRejectedValueOnce(new ApiError(404, 'Task not found'));
    editTitle.mockImplementationOnce(async (request: EditTitleRequest): Promise<EditTitleResult> => {
      const outcome = await request.save('Prune the climbing roses');
      return outcome.kind === 'gone' ? 'gone' : 'cancelled';
    });
    const result = await behaviour.act('edit', ROSES_ROW, CTX);
    expect(result).toEqual({ notice: TASK_GONE_MESSAGE, reload: true });
  });

  it('does nothing when the delete is cancelled and returns focus to the button', async () => {
    const { behaviour, client, confirmDelete, view } = setup();
    const result = await behaviour.act('delete', ROSES_ROW, CTX);
    expect(confirmDelete).toHaveBeenCalledWith('Prune the roses');
    expect(client.remove).not.toHaveBeenCalled();
    expect(view.focusDeleteButton).toHaveBeenCalledWith(1);
    expect(result).toEqual({});
  });

  it('deletes a confirmed task and reloads', async () => {
    const { behaviour, client, confirmDelete } = setup();
    confirmDelete.mockResolvedValueOnce(true);
    const result = await behaviour.act('delete', ROSES_ROW, CTX);
    expect(client.remove).toHaveBeenCalledWith('task-roses');
    expect(result).toEqual({ reload: true });
  });

  it('reports a failed delete', async () => {
    const { behaviour, client, confirmDelete } = setup();
    confirmDelete.mockResolvedValueOnce(true);
    client.remove.mockRejectedValueOnce(new ApiError(500, 'Something went wrong. Please try again.'));
    const result = await behaviour.act('delete', ROSES_ROW, CTX);
    expect(result).toEqual({ error: DELETE_FAILED_MESSAGE });
  });
});

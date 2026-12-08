import { describe, expect, it } from 'vitest';
import type { ScreenContext } from '../../screen-kit.js';
import { ApiError } from '../../core/http.js';
import type { CreateTodoInput, RenameTodoInput, SetTodoDoneInput, Todo } from '../../models/todo.js';
import type { TodosClient } from './api/todos-client.js';
import {
  ADD_TASK_BUTTON_LABEL,
  createHomeBehaviour,
  homeDataOf,
  HOME_ACTIONS,
  HOME_HEADING,
  NEW_TASK_FIELD,
  todoToRow,
} from './HomeBehaviour.js';
import { LOAD_FAILED_MESSAGE, TASK_GONE_MESSAGE, type TaskRef } from './my-tasks-model.js';

const ctx: ScreenContext = { params: {}, query: {}, path: '/' };

function todo(id: string, title: string, createdAt: string, done = false): Todo {
  return { id, title, done, createdAt, updatedAt: createdAt };
}

class FakeClient implements TodosClient {
  todos: Todo[];
  failure: Error | null = null;
  created: string[] = [];
  renamed: Array<{ id: string; title: string }> = [];
  doneSet: Array<{ id: string; done: boolean }> = [];
  removed: string[] = [];

  constructor(todos: Todo[]) {
    this.todos = [...todos];
  }

  private check(): void {
    if (this.failure !== null) {
      const failure = this.failure;
      this.failure = null;
      throw failure;
    }
  }

  async list(): Promise<Todo[]> {
    this.check();
    return [...this.todos];
  }

  async create(input: CreateTodoInput): Promise<Todo> {
    this.check();
    this.created.push(input.title);
    const added = todo('task-new', input.title, '2025-03-10T09:00:00.000Z');
    this.todos.push(added);
    return added;
  }

  async rename(id: string, input: RenameTodoInput): Promise<Todo> {
    this.check();
    this.renamed.push({ id, title: input.title });
    return todo(id, input.title, '2025-03-01T09:00:00.000Z');
  }

  async setDone(id: string, input: SetTodoDoneInput): Promise<Todo> {
    this.check();
    this.doneSet.push({ id, done: input.done });
    return todo(id, 'Any', '2025-03-01T09:00:00.000Z', input.done);
  }

  async remove(id: string): Promise<void> {
    this.check();
    this.removed.push(id);
  }
}

interface Harness {
  client: FakeClient;
  asked: TaskRef[];
  confirmed: TaskRef[];
  adds: number;
}

function setup(options: { newTitle?: string | null; confirm?: boolean } = {}): {
  harness: Harness;
  behaviour: ReturnType<typeof createHomeBehaviour>;
} {
  const harness: Harness = {
    client: new FakeClient([
      todo('task-a', 'Water the plants', '2025-03-01T09:00:00.000Z'),
      todo('task-b', 'Renew car insurance', '2025-03-02T09:00:00.000Z', true),
    ]),
    asked: [],
    confirmed: [],
    adds: 0,
  };
  const behaviour = createHomeBehaviour({
    client: harness.client,
    askNewTitle: async (task: TaskRef): Promise<string | null> => {
      harness.asked.push(task);
      return options.newTitle === undefined ? 'Water the herbs' : options.newTitle;
    },
    confirmDelete: async (task: TaskRef): Promise<boolean> => {
      harness.confirmed.push(task);
      return options.confirm ?? true;
    },
    afterAdd: (): void => {
      harness.adds += 1;
    },
    onLoad: (): void => undefined,
  });
  return { harness, behaviour };
}

/** A row as the screen kit hands it to act(): a plain record of the row's fields. */
function rowRecordOf(item: Todo): Readonly<Record<string, unknown>> {
  return { ...todoToRow(item) };
}

const rowA = rowRecordOf(todo('task-a', 'Water the plants', '2025-03-01T09:00:00.000Z'));
const rowB = rowRecordOf(todo('task-b', 'Renew car insurance', '2025-03-02T09:00:00.000Z', true));

describe('HomeBehaviour load', () => {
  it('shows the todos newest first with the remaining count', async () => {
    const { behaviour } = setup();
    const data = await behaviour.load(ctx);
    expect(data).toEqual({
      text: { h1: HOME_HEADING, addTaskButton: ADD_TASK_BUTTON_LABEL, count: '1 task left' },
      list1: [rowB, rowA],
    });
  });

  it('shows the heading "My To-Do List" and the button "Please Add a task"', () => {
    const data = homeDataOf([]);
    expect(data.text?.h1).toBe('My To-Do List');
    expect(data.text?.addTaskButton).toBe('Please Add a task');
  });

  it('marks done rows with the done shape and names controls by title', () => {
    expect(rowB).toMatchObject({ v: 1, rowId: 'task-b', inputAriaLabel: 'Mark done: Renew car insurance' });
    expect(rowA).toMatchObject({ v: 0, btnAriaLabel: 'Edit Water the plants', btnAriaLabel2: 'Delete Water the plants' });
  });

  it('gives an empty list and a zero count when there are no todos', () => {
    expect(homeDataOf([])).toEqual({
      text: { h1: HOME_HEADING, addTaskButton: ADD_TASK_BUTTON_LABEL, count: '0 tasks left' },
      list1: [],
    });
  });

  it('throws a readable message when the list cannot load', async () => {
    const { harness, behaviour } = setup();
    harness.client.failure = new ApiError(500, 'internal_error', 'Database down');
    await expect(behaviour.load(ctx)).rejects.toThrow(LOAD_FAILED_MESSAGE);
  });
});

describe('HomeBehaviour add', () => {
  it('rejects a blank title without calling the API', async () => {
    const { harness, behaviour } = setup();
    const result = await behaviour.act?.(HOME_ACTIONS.add, { values: { [NEW_TASK_FIELD]: '   ' } }, ctx);
    expect(result).toEqual({ fieldErrors: { [NEW_TASK_FIELD]: 'Enter some text for the task' } });
    expect(harness.client.created).toEqual([]);
  });

  it('creates the trimmed title and reloads', async () => {
    const { harness, behaviour } = setup();
    const result = await behaviour.act?.(HOME_ACTIONS.add, { values: { [NEW_TASK_FIELD]: '  Buy bread  ' } }, ctx);
    expect(result).toEqual({ reload: true });
    expect(harness.client.created).toEqual(['Buy bread']);
    expect(harness.adds).toBe(1);
  });

  it('keeps the screen and says the change was not saved when the API fails', async () => {
    const { harness, behaviour } = setup();
    harness.client.failure = new ApiError(0, 'network_error', 'Could not reach the server. The change was not saved.');
    const result = await behaviour.act?.(HOME_ACTIONS.add, { values: { [NEW_TASK_FIELD]: 'Buy bread' } }, ctx);
    expect(result).toEqual({ error: 'Could not reach the server. The change was not saved.' });
    expect(harness.adds).toBe(0);
  });
});

describe('HomeBehaviour edit', () => {
  it('saves the new wording', async () => {
    const { harness, behaviour } = setup();
    const result = await behaviour.act?.(HOME_ACTIONS.edit, { list: 'list1', rowIndex: 1, row: rowA }, ctx);
    expect(result).toEqual({ reload: true });
    expect(harness.asked).toEqual([{ id: 'task-a', title: 'Water the plants' }]);
    expect(harness.client.renamed).toEqual([{ id: 'task-a', title: 'Water the herbs' }]);
  });

  it('does not call the API when cancelled', async () => {
    const { harness, behaviour } = setup({ newTitle: null });
    const result = await behaviour.act?.(HOME_ACTIONS.edit, { list: 'list1', rowIndex: 1, row: rowA }, ctx);
    expect(result).toBeUndefined();
    expect(harness.client.renamed).toEqual([]);
  });

  it('reloads with an error when the task was deleted elsewhere', async () => {
    const { harness, behaviour } = setup();
    harness.client.failure = new ApiError(404, 'not_found', 'No task with that id.');
    const result = await behaviour.act?.(HOME_ACTIONS.edit, { list: 'list1', rowIndex: 1, row: rowA }, ctx);
    expect(result).toEqual({ error: TASK_GONE_MESSAGE, reload: true });
  });
});

describe('HomeBehaviour delete', () => {
  it('deletes after confirmation', async () => {
    const { harness, behaviour } = setup();
    const result = await behaviour.act?.(HOME_ACTIONS.remove, { list: 'list1', rowIndex: 0, row: rowB }, ctx);
    expect(result).toEqual({ reload: true });
    expect(harness.confirmed).toEqual([{ id: 'task-b', title: 'Renew car insurance' }]);
    expect(harness.client.removed).toEqual(['task-b']);
  });

  it('changes nothing when cancelled', async () => {
    const { harness, behaviour } = setup({ confirm: false });
    const result = await behaviour.act?.(HOME_ACTIONS.remove, { list: 'list1', rowIndex: 0, row: rowB }, ctx);
    expect(result).toBeUndefined();
    expect(harness.client.removed).toEqual([]);
  });
});

describe('HomeBehaviour toggle', () => {
  it('marks a task done', async () => {
    const { harness, behaviour } = setup();
    const result = await behaviour.act?.(HOME_ACTIONS.toggle, { list: 'list1', rowIndex: 1, row: rowA, value: true }, ctx);
    expect(result).toEqual({ reload: true });
    expect(harness.client.doneSet).toEqual([{ id: 'task-a', done: true }]);
  });

  it('marks a task not done', async () => {
    const { harness, behaviour } = setup();
    await behaviour.act?.(HOME_ACTIONS.toggle, { list: 'list1', rowIndex: 0, row: rowB, value: false }, ctx);
    expect(harness.client.doneSet).toEqual([{ id: 'task-b', done: false }]);
  });

  it('reloads to restore the checkbox when saving fails', async () => {
    const { harness, behaviour } = setup();
    harness.client.failure = new ApiError(500, 'internal_error', 'The change was not saved.');
    const result = await behaviour.act?.(HOME_ACTIONS.toggle, { list: 'list1', rowIndex: 1, row: rowA, value: true }, ctx);
    expect(result).toEqual({ error: 'The change was not saved.', reload: true });
  });
});

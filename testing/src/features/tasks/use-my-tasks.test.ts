// @vitest-environment jsdom
import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import { ApiError } from '../../core/http.js';
import type { CreateTodoInput, RenameTodoInput, SetTodoDoneInput, Todo } from '../../models/todo.js';
import type { TodosClient } from './api/todos-client.js';
import { LOAD_FAILED_MESSAGE, TASK_GONE_MESSAGE } from './my-tasks-model.js';
import { useMyTasks, type ActionResult, type MyTasksController } from './use-my-tasks.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

function todo(id: string, title: string, createdAt: string, done = false): Todo {
  return { id, title, done, createdAt, updatedAt: createdAt };
}

class FakeClient implements TodosClient {
  todos: Todo[];
  failure: Error | null = null;
  created: string[] = [];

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

  private find(id: string): Todo {
    const found = this.todos.find((t: Todo) => t.id === id);
    if (found === undefined) throw new ApiError(404, 'not_found', 'No task with that id.');
    return found;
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
    const updated = { ...this.find(id), title: input.title };
    this.todos = this.todos.map((t: Todo) => (t.id === id ? updated : t));
    return updated;
  }

  async setDone(id: string, input: SetTodoDoneInput): Promise<Todo> {
    this.check();
    const updated = { ...this.find(id), done: input.done };
    this.todos = this.todos.map((t: Todo) => (t.id === id ? updated : t));
    return updated;
  }

  async remove(id: string): Promise<void> {
    this.check();
    this.find(id);
    this.todos = this.todos.filter((t: Todo) => t.id !== id);
  }
}

let root: Root | null = null;
let container: HTMLDivElement | null = null;

async function flush(): Promise<void> {
  await act(async () => {
    await new Promise<void>((resolve: () => void) => setTimeout(resolve, 0));
  });
}

async function mount(client: TodosClient): Promise<() => MyTasksController> {
  let latest: MyTasksController | null = null;
  function Probe(): null {
    latest = useMyTasks(client);
    return null;
  }
  const host = document.createElement('div');
  document.body.appendChild(host);
  container = host;
  const created = createRoot(host);
  root = created;
  await act(async () => {
    created.render(createElement(Probe));
  });
  await flush();
  return (): MyTasksController => {
    if (latest === null) throw new Error('The hook did not render');
    return latest;
  };
}

function seeded(): FakeClient {
  return new FakeClient([
    todo('task-a', 'Water the plants', '2025-03-01T09:00:00.000Z'),
    todo('task-b', 'Renew car insurance', '2025-03-02T09:00:00.000Z', true),
    todo('task-c', 'Book dentist appointment', '2025-03-03T09:00:00.000Z'),
  ]);
}

afterEach(async () => {
  const current = root;
  if (current !== null) {
    await act(async () => {
      current.unmount();
    });
  }
  root = null;
  container?.remove();
  container = null;
});

describe('useMyTasks', () => {
  it('loads the list newest first with the remaining count', async () => {
    const get = await mount(seeded());
    expect(get().status).toBe('ready');
    expect(get().todos.map((t: Todo) => t.id)).toEqual(['task-c', 'task-b', 'task-a']);
    expect(get().remainingCount).toBe(2);
  });

  it('reports a load failure and recovers on reload', async () => {
    const client = seeded();
    client.failure = new ApiError(500, 'internal_error', 'Database down');
    const get = await mount(client);
    expect(get().status).toBe('error');
    expect(get().loadError).toBe(LOAD_FAILED_MESSAGE);
    await act(async () => {
      await get().reload();
    });
    expect(get().status).toBe('ready');
    expect(get().todos).toHaveLength(3);
  });

  it('rejects a blank title without calling the API', async () => {
    const client = seeded();
    const get = await mount(client);
    let result: ActionResult | null = null;
    await act(async () => {
      result = await get().addTodo('   ');
    });
    expect(result).toEqual({ ok: false, message: 'Enter some text for the task' });
    expect(client.created).toEqual([]);
  });

  it('adds a task at the top once the server saved it', async () => {
    const client = seeded();
    const get = await mount(client);
    let result: ActionResult | null = null;
    await act(async () => {
      result = await get().addTodo('  Buy bread  ');
    });
    expect(result).toEqual({ ok: true });
    expect(client.created).toEqual(['Buy bread']);
    expect(get().todos[0].title).toBe('Buy bread');
    expect(get().remainingCount).toBe(3);
  });

  it('toggles done and updates the count without moving the task', async () => {
    const get = await mount(seeded());
    await act(async () => {
      await get().toggleDone('task-a');
    });
    expect(get().todos.map((t: Todo) => t.id)).toEqual(['task-c', 'task-b', 'task-a']);
    expect(get().todos[2].done).toBe(true);
    expect(get().remainingCount).toBe(1);
    expect(get().pendingIds).toEqual([]);
  });

  it('renames in place', async () => {
    const get = await mount(seeded());
    await act(async () => {
      await get().renameTodo('task-b', 'Renew home insurance');
    });
    expect(get().todos[1].title).toBe('Renew home insurance');
  });

  it('removes a task after the server deleted it', async () => {
    const get = await mount(seeded());
    await act(async () => {
      await get().removeTodo('task-c');
    });
    expect(get().todos.map((t: Todo) => t.id)).toEqual(['task-b', 'task-a']);
  });

  it('drops a task deleted elsewhere and says so', async () => {
    const client = seeded();
    const get = await mount(client);
    client.todos = client.todos.filter((t: Todo) => t.id !== 'task-a');
    let result: ActionResult | null = null;
    await act(async () => {
      result = await get().toggleDone('task-a');
    });
    expect(result).toEqual({ ok: false, message: TASK_GONE_MESSAGE });
    expect(get().todos.map((t: Todo) => t.id)).toEqual(['task-c', 'task-b']);
  });

  it('keeps the list unchanged when a change fails', async () => {
    const client = seeded();
    const get = await mount(client);
    client.failure = new ApiError(0, 'network_error', 'Could not reach the server. The change was not saved.');
    let result: ActionResult | null = null;
    await act(async () => {
      result = await get().toggleDone('task-c');
    });
    expect(result).toEqual({ ok: false, message: 'Could not reach the server. The change was not saved.' });
    expect(get().todos[0].done).toBe(false);
    expect(get().remainingCount).toBe(2);
  });
});

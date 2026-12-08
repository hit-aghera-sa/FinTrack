// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { ApiError } from '../../core/http.js';
import type { SetTodoDoneInput, Todo } from '../../models/todo.js';
import type { TodosClient } from '../tasks/api/todos-client.js';
import { COMPLETED_MESSAGES } from './completed-model.js';
import { COMPLETED_PAGE_TEST_ID, COMPLETED_TEST_IDS, CompletedTasksPage } from './CompletedTasksPage.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

function todo(id: string, title: string, done: boolean, createdAt: string): Todo {
  return { id, title, done, createdAt, updatedAt: createdAt };
}

const plants = todo('a', 'Water the plants', true, '2025-03-01T09:00:00.000Z');
const milk = todo('b', 'Buy oat milk', false, '2025-03-02T09:00:00.000Z');

interface FakeState {
  listCalls: number;
  setDoneCalls: Array<{ id: string; done: boolean }>;
}

interface FakeOptions {
  list: (call: number) => Promise<Todo[]>;
  setDone?: (id: string, input: SetTodoDoneInput) => Promise<Todo>;
}

function fakeClient(options: FakeOptions): { client: TodosClient; state: FakeState } {
  const state: FakeState = { listCalls: 0, setDoneCalls: [] };
  const client: TodosClient = {
    list(): Promise<Todo[]> {
      state.listCalls += 1;
      return options.list(state.listCalls);
    },
    create(): Promise<Todo> {
      return Promise.reject(new Error('create is not used here'));
    },
    rename(): Promise<Todo> {
      return Promise.reject(new Error('rename is not used here'));
    },
    setDone(id: string, input: SetTodoDoneInput): Promise<Todo> {
      state.setDoneCalls.push({ id, done: input.done });
      if (options.setDone === undefined) return Promise.reject(new Error('setDone is not set up'));
      return options.setDone(id, input);
    },
    remove(): Promise<void> {
      return Promise.reject(new Error('remove is not used here'));
    },
  };
  return { client, state };
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
});

async function flush(): Promise<void> {
  await act(async () => {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
    });
  });
}

async function mount(client: TodosClient): Promise<void> {
  await act(async () => {
    root.render(<CompletedTasksPage client={client} />);
  });
  await flush();
}

function byTestId(id: string): HTMLElement | null {
  return container.querySelector<HTMLElement>(`[data-testid="${id}"]`);
}

function rows(): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(`[data-testid="${COMPLETED_TEST_IDS.row}"]`));
}

function required<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new Error(`Missing ${what}`);
  return value;
}

describe('CompletedTasksPage', () => {
  it('shows a loading indicator while the list loads', async () => {
    const { client } = fakeClient({ list: () => new Promise<Todo[]>(() => undefined) });
    await mount(client);
    expect(byTestId(COMPLETED_PAGE_TEST_ID)).not.toBeNull();
    expect(byTestId(COMPLETED_TEST_IDS.loading)?.textContent).toContain(COMPLETED_MESSAGES.loading);
  });

  it('shows progress and lists the finished tasks', async () => {
    const { client } = fakeClient({ list: () => Promise.resolve([plants, milk]) });
    await mount(client);
    const text = container.textContent ?? '';
    expect(text).toContain('Completed tasks');
    expect(text).toContain('mark as not done');
    expect(byTestId(COMPLETED_TEST_IDS.progress)?.textContent).toContain('1 of 2 done');
    const listed = rows();
    expect(listed).toHaveLength(1);
    expect(listed[0]?.textContent).toContain('Water the plants');
    expect(text).not.toContain('Buy oat milk');
  });

  it('moves a task back only after the server confirms', async () => {
    let confirm: (value: Todo) => void = () => undefined;
    const { client, state } = fakeClient({
      list: () => Promise.resolve([plants, milk]),
      setDone: () =>
        new Promise<Todo>((resolve) => {
          confirm = resolve;
        }),
    });
    await mount(client);
    const button = required(
      container.querySelector<HTMLButtonElement>(`[data-testid="${COMPLETED_TEST_IDS.markNotDone}"]`),
      'mark as not done button',
    );
    expect(button.textContent).toContain('Mark as not done');
    expect(button.textContent).toContain('Water the plants');

    await act(async () => {
      button.click();
    });
    await flush();
    expect(state.setDoneCalls).toEqual([{ id: 'a', done: false }]);
    expect(rows()).toHaveLength(1);
    expect(button.disabled).toBe(true);

    await act(async () => {
      confirm({ ...plants, done: false });
    });
    await flush();
    expect(rows()).toHaveLength(0);
    expect(byTestId(COMPLETED_TEST_IDS.progress)?.textContent).toContain('0 of 2 done');
    expect(byTestId(COMPLETED_TEST_IDS.empty)?.textContent).toContain(COMPLETED_MESSAGES.noneFinished);
    expect(byTestId(COMPLETED_TEST_IDS.notice)?.textContent).toContain('Water the plants');
  });

  it('keeps the task and says the change was not saved when the request fails', async () => {
    const { client } = fakeClient({
      list: () => Promise.resolve([plants, milk]),
      setDone: () => Promise.reject(new ApiError(500, 'internal_error', 'Broken')),
    });
    await mount(client);
    const button = required(
      container.querySelector<HTMLButtonElement>(`[data-testid="${COMPLETED_TEST_IDS.markNotDone}"]`),
      'mark as not done button',
    );
    await act(async () => {
      button.click();
    });
    await flush();
    expect(rows()).toHaveLength(1);
    expect(byTestId(COMPLETED_TEST_IDS.message)?.textContent).toBe(COMPLETED_MESSAGES.notSaved);
    expect(byTestId(COMPLETED_TEST_IDS.progress)?.textContent).toContain('1 of 2 done');
  });

  it('takes a task deleted elsewhere off the page', async () => {
    const { client } = fakeClient({
      list: () => Promise.resolve([plants, milk]),
      setDone: () => Promise.reject(new ApiError(404, 'not_found', 'Not found')),
    });
    await mount(client);
    const button = required(
      container.querySelector<HTMLButtonElement>(`[data-testid="${COMPLETED_TEST_IDS.markNotDone}"]`),
      'mark as not done button',
    );
    await act(async () => {
      button.click();
    });
    await flush();
    expect(rows()).toHaveLength(0);
    expect(byTestId(COMPLETED_TEST_IDS.message)?.textContent).toBe(COMPLETED_MESSAGES.gone);
    expect(byTestId(COMPLETED_TEST_IDS.progress)?.textContent).toContain('0 of 1 done');
  });

  it('shows an error with Retry when loading fails, and reloads on Retry', async () => {
    const { client, state } = fakeClient({
      list: (call: number) =>
        call === 1 ? Promise.reject(new ApiError(0, 'network_error', 'Offline')) : Promise.resolve([]),
    });
    await mount(client);
    expect(byTestId(COMPLETED_TEST_IDS.error)?.textContent).toContain(COMPLETED_MESSAGES.loadFailed);
    const retry = required(
      container.querySelector<HTMLButtonElement>(`[data-testid="${COMPLETED_TEST_IDS.retry}"]`),
      'retry button',
    );
    await act(async () => {
      retry.click();
    });
    await flush();
    expect(state.listCalls).toBe(2);
    expect(byTestId(COMPLETED_TEST_IDS.error)).toBeNull();
    expect(byTestId(COMPLETED_TEST_IDS.empty)?.textContent).toContain(COMPLETED_MESSAGES.noTasks);
    expect(byTestId(COMPLETED_TEST_IDS.progress)?.textContent).toContain('0 of 0 done');
  });
});

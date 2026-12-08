// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { TaskDto } from '../../models/task.js';
import { LOAD_FAILED_MESSAGE, TASK_GONE_MESSAGE, UPDATE_FAILED_MESSAGE } from './task-messages.js';
import { appendTask, replaceTask, useMyTasks, withoutTask, type MyTasksState } from './use-my-tasks.js';

const FERNS: TaskDto = { id: 'task-ferns', title: 'Water the ferns', done: false, createdAt: '2025-01-02T09:00:00.000Z' };
const ROSES: TaskDto = { id: 'task-roses', title: 'Prune the roses', done: true, createdAt: '2025-01-02T10:00:00.000Z' };

interface FakeApi {
  tasks: TaskDto[];
  failStatus: number | null;
  requests: string[];
  hold: Promise<void> | null;
}

function respond(status: number, body?: unknown): Response {
  if (body === undefined) {
    return new Response(null, { status });
  }
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function installApi(seed: TaskDto[]): FakeApi {
  const api: FakeApi = { tasks: seed.map((task: TaskDto) => ({ ...task })), failStatus: null, requests: [], hold: null };
  let created = 0;
  const handler = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const method = init?.method ?? 'GET';
    api.requests.push(`${method} ${url}`);
    if (api.hold !== null) {
      await api.hold;
    }
    if (api.failStatus !== null) {
      return respond(api.failStatus, { error: 'Task not found' });
    }
    const body: Record<string, unknown> =
      typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};
    if (url === '/api/tasks' && method === 'GET') {
      return respond(200, api.tasks);
    }
    if (url === '/api/tasks' && method === 'POST') {
      created += 1;
      const task: TaskDto = { id: `task-new-${created}`, title: String(body.title), done: false, createdAt: '2025-01-03T09:00:00.000Z' };
      api.tasks.push(task);
      return respond(201, task);
    }
    const match = /^\/api\/tasks\/([^/]+)(\/done)?$/.exec(url);
    if (match === null) {
      return respond(404, { error: 'Not found' });
    }
    const id = decodeURIComponent(match[1] ?? '');
    const index = api.tasks.findIndex((task: TaskDto) => task.id === id);
    const existing = api.tasks[index];
    if (existing === undefined) {
      return respond(404, { error: 'Task not found' });
    }
    if (match[2] === '/done' && method === 'PUT') {
      const next: TaskDto = { ...existing, done: body.done === true };
      api.tasks[index] = next;
      return respond(200, next);
    }
    if (method === 'PATCH') {
      const next: TaskDto = { ...existing, title: String(body.title) };
      api.tasks[index] = next;
      return respond(200, next);
    }
    if (method === 'DELETE') {
      api.tasks.splice(index, 1);
      return respond(204);
    }
    return respond(405, { error: 'Method not allowed' });
  };
  vi.stubGlobal('fetch', vi.fn(handler));
  return api;
}

let latest: MyTasksState | null = null;
let root: Root | null = null;
let host: HTMLDivElement | null = null;

function Probe(): null {
  latest = useMyTasks();
  return null;
}

function current(): MyTasksState {
  if (latest === null) {
    throw new Error('The hook has not rendered yet');
  }
  return latest;
}

async function mount(): Promise<void> {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  root.render(createElement(Probe));
  await vi.waitFor(() => {
    expect(current().status).not.toBe('loading');
  });
}

afterEach(() => {
  root?.unmount();
  root = null;
  host?.remove();
  host = null;
  latest = null;
  vi.unstubAllGlobals();
});

describe('list helpers', () => {
  it('replace, remove and append tasks without reordering', () => {
    const renamed: TaskDto = { ...FERNS, title: 'Water the roses' };
    expect(replaceTask([FERNS, ROSES], renamed)).toEqual([renamed, ROSES]);
    expect(withoutTask([FERNS, ROSES], 'task-ferns')).toEqual([ROSES]);
    expect(appendTask([FERNS], ROSES)).toEqual([FERNS, ROSES]);
  });
});

describe('useMyTasks', () => {
  it('loads the full list when the screen opens', async () => {
    installApi([FERNS, ROSES]);
    await mount();
    expect(current().status).toBe('ready');
    expect(current().tasks).toEqual([FERNS, ROSES]);
  });

  it('reports a failed load and recovers on reload', async () => {
    const api = installApi([FERNS]);
    api.failStatus = 500;
    await mount();
    expect(current().status).toBe('error');
    expect(current().error).toBe(LOAD_FAILED_MESSAGE);
    api.failStatus = null;
    await current().reload();
    await vi.waitFor(() => {
      expect(current().status).toBe('ready');
    });
    expect(current().tasks).toEqual([FERNS]);
  });

  it('adds a trimmed task at the end and ignores a blank one', async () => {
    const api = installApi([FERNS]);
    await mount();
    await expect(current().addTask('   ')).resolves.toBe(false);
    expect(api.requests.filter((request: string) => request.startsWith('POST'))).toEqual([]);
    await expect(current().addTask('  Call Priya about lunch  ')).resolves.toBe(true);
    await vi.waitFor(() => {
      expect(current().tasks.map((task: TaskDto) => task.title)).toEqual(['Water the ferns', 'Call Priya about lunch']);
    });
  });

  it('ticks a task off only once the server confirms it', async () => {
    const api = installApi([FERNS, ROSES]);
    await mount();
    let release: () => void = () => undefined;
    api.hold = new Promise<void>((resolve: () => void) => {
      release = resolve;
    });
    const result = current().toggleDone('task-ferns', true);
    await vi.waitFor(() => {
      expect(current().pendingIds).toEqual(['task-ferns']);
    });
    expect(current().tasks[0]?.done).toBe(false);
    release();
    await expect(result).resolves.toBe(true);
    await vi.waitFor(() => {
      expect(current().pendingIds).toEqual([]);
      expect(current().tasks[0]?.done).toBe(true);
    });
  });

  it('leaves the list unchanged when an update fails', async () => {
    const api = installApi([FERNS, ROSES]);
    await mount();
    api.failStatus = 500;
    await expect(current().toggleDone('task-ferns', true)).resolves.toBe(false);
    await vi.waitFor(() => {
      expect(current().error).toBe(UPDATE_FAILED_MESSAGE);
    });
    expect(current().tasks).toEqual([FERNS, ROSES]);
  });

  it('edits a title in place and deletes a task', async () => {
    installApi([FERNS, ROSES]);
    await mount();
    await expect(current().editTask('task-ferns', 'Water the roses')).resolves.toBe(true);
    await vi.waitFor(() => {
      expect(current().tasks.map((task: TaskDto) => task.title)).toEqual(['Water the roses', 'Prune the roses']);
    });
    await expect(current().deleteTask('task-roses')).resolves.toBe(true);
    await vi.waitFor(() => {
      expect(current().tasks.map((task: TaskDto) => task.id)).toEqual(['task-ferns']);
    });
  });

  it('removes a task that no longer exists and says so', async () => {
    const api = installApi([FERNS, ROSES]);
    await mount();
    api.failStatus = 404;
    await expect(current().editTask('task-roses', 'Prune the climbing roses')).resolves.toBe(false);
    await vi.waitFor(() => {
      expect(current().error).toBe(TASK_GONE_MESSAGE);
      expect(current().tasks).toEqual([FERNS]);
    });
  });
});

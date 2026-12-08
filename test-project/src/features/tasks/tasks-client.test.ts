import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../core/http.js';
import type { TaskDto } from '../../models/task.js';
import { isNotFound, isTaskDto, taskPath, tasksClient } from './tasks-client.js';

const FERNS: TaskDto = { id: 'task-ferns', title: 'Water the ferns', done: false, createdAt: '2025-01-02T09:00:00.000Z' };

interface Call {
  url: string;
  method: string;
  body: unknown;
}

function stubFetch(status: number, body?: unknown): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit): Promise<Response> => {
      calls.push({
        url: input,
        method: init?.method ?? 'GET',
        body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
      });
      if (body === undefined) {
        return new Response(null, { status });
      }
      return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    }),
  );
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('tasksClient', () => {
  it('lists every task with GET /api/tasks', async () => {
    const calls = stubFetch(200, [FERNS]);
    await expect(tasksClient.list()).resolves.toEqual([FERNS]);
    expect(calls).toEqual([{ url: '/api/tasks', method: 'GET', body: undefined }]);
  });

  it('rejects a list answer that is not a list of tasks', async () => {
    stubFetch(200, { tasks: 'none' });
    await expect(tasksClient.list()).rejects.toBeInstanceOf(ApiError);
  });

  it('creates a task with POST /api/tasks', async () => {
    const calls = stubFetch(201, FERNS);
    await expect(tasksClient.create('Water the ferns')).resolves.toEqual(FERNS);
    expect(calls[0]).toEqual({ url: '/api/tasks', method: 'POST', body: { title: 'Water the ferns' } });
  });

  it('renames a task with PATCH /api/tasks/:id', async () => {
    const calls = stubFetch(200, { ...FERNS, title: 'Water the roses' });
    const saved = await tasksClient.updateTitle('task-ferns', 'Water the roses');
    expect(saved.title).toBe('Water the roses');
    expect(calls[0]).toEqual({ url: '/api/tasks/task-ferns', method: 'PATCH', body: { title: 'Water the roses' } });
  });

  it('ticks a task off with PUT /api/tasks/:id/done', async () => {
    const calls = stubFetch(200, { ...FERNS, done: true });
    const saved = await tasksClient.setDone('task-ferns', true);
    expect(saved.done).toBe(true);
    expect(calls[0]).toEqual({ url: '/api/tasks/task-ferns/done', method: 'PUT', body: { done: true } });
  });

  it('deletes a task with DELETE /api/tasks/:id', async () => {
    const calls = stubFetch(204);
    await expect(tasksClient.remove('task-ferns')).resolves.toBeUndefined();
    expect(calls[0]).toEqual({ url: '/api/tasks/task-ferns', method: 'DELETE', body: undefined });
  });

  it('reports a task that no longer exists as not found', async () => {
    stubFetch(404, { error: 'Task not found' });
    const failure: unknown = await tasksClient.remove('task-ferns').then(
      () => null,
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(ApiError);
    expect(isNotFound(failure)).toBe(true);
    expect(isNotFound(new ApiError(500, 'Something went wrong. Please try again.'))).toBe(false);
  });

  it('encodes ids in task addresses and recognises task shapes', () => {
    expect(taskPath('a b')).toBe('/api/tasks/a%20b');
    expect(isTaskDto(FERNS)).toBe(true);
    expect(isTaskDto({ id: 'task-ferns', title: 'Water the ferns' })).toBe(false);
  });
});

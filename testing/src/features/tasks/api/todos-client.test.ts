import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../../core/http.js';
import type { Todo } from '../../../models/todo.js';
import { todosClient } from './todos-client.js';

interface FetchCall {
  url: string;
  init: RequestInit | undefined;
}

const saved: Todo = {
  id: 'task-a',
  title: 'Pick up dry cleaning',
  done: false,
  createdAt: '2025-03-01T09:00:00.000Z',
  updatedAt: '2025-03-01T09:00:00.000Z',
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function stubFetch(respond: () => Response): FetchCall[] {
  const calls: FetchCall[] = [];
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    calls.push({ url: String(input), init });
    return respond();
  });
  return calls;
}

function bodyOf(call: FetchCall): unknown {
  return JSON.parse(String(call.init?.body));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('todosClient', () => {
  it('lists todos with GET /api/todos', async () => {
    const calls = stubFetch(() => json(200, [saved]));
    await expect(todosClient.list()).resolves.toEqual([saved]);
    expect(calls[0].url).toBe('/api/todos');
    expect(calls[0].init?.method).toBe('GET');
  });

  it('creates with POST /api/todos', async () => {
    const calls = stubFetch(() => json(201, saved));
    await expect(todosClient.create({ title: 'Pick up dry cleaning' })).resolves.toEqual(saved);
    expect(calls[0].init?.method).toBe('POST');
    expect(bodyOf(calls[0])).toEqual({ title: 'Pick up dry cleaning' });
  });

  it('renames with PATCH /api/todos/:id', async () => {
    const calls = stubFetch(() => json(200, { ...saved, title: 'Collect the suit' }));
    const result = await todosClient.rename('task-a', { title: 'Collect the suit' });
    expect(result.title).toBe('Collect the suit');
    expect(calls[0].url).toBe('/api/todos/task-a');
    expect(calls[0].init?.method).toBe('PATCH');
    expect(bodyOf(calls[0])).toEqual({ title: 'Collect the suit' });
  });

  it('sets done with PATCH /api/todos/:id/done', async () => {
    const calls = stubFetch(() => json(200, { ...saved, done: true }));
    const result = await todosClient.setDone('task-a', { done: true });
    expect(result.done).toBe(true);
    expect(calls[0].url).toBe('/api/todos/task-a/done');
    expect(bodyOf(calls[0])).toEqual({ done: true });
  });

  it('removes with DELETE /api/todos/:id and a 204', async () => {
    const calls = stubFetch(() => new Response(null, { status: 204 }));
    await expect(todosClient.remove('task-a')).resolves.toBeUndefined();
    expect(calls[0].init?.method).toBe('DELETE');
  });

  it('turns a 404 into a not_found ApiError', async () => {
    stubFetch(() => json(404, { error: 'not_found', message: 'No task with that id.' }));
    const attempt = todosClient.remove('task-a');
    await expect(attempt).rejects.toBeInstanceOf(ApiError);
    await expect(attempt).rejects.toMatchObject({ status: 404, code: 'not_found' });
  });

  it('rejects an answer that is not a todo', async () => {
    stubFetch(() => json(200, { nothing: 'here' }));
    await expect(todosClient.create({ title: 'Pick up dry cleaning' })).rejects.toBeInstanceOf(ApiError);
  });
});

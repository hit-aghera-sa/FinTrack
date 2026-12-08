import { describe, it, expect, afterEach } from 'vitest';
import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import {
  registerDeleteTodoRoute,
  isTodoId,
  TODO_DELETE_MESSAGES,
} from './delete-todo.js';
import type { TodoDeleteDeps } from './delete-todo.js';

const KNOWN_ID = '3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e';
const UNKNOWN_ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

interface FakeRepo {
  deps: TodoDeleteDeps;
  calls: string[];
  rows: Set<string>;
}

function fakeRepository(options: { fail?: boolean } = {}): FakeRepo {
  const calls: string[] = [];
  const rows = new Set<string>([KNOWN_ID]);
  const deps: TodoDeleteDeps = {
    repository: {
      async remove(id: string): Promise<boolean> {
        calls.push(id);
        if (options.fail === true) {
          throw new Error('database unavailable');
        }
        return rows.delete(id);
      },
    },
  };
  return { deps, calls, rows };
}

let app: FastifyInstance | undefined;

async function buildApp(deps: TodoDeleteDeps): Promise<FastifyInstance> {
  const instance = Fastify({ logger: false });
  registerDeleteTodoRoute(instance, deps);
  await instance.ready();
  app = instance;
  return instance;
}

afterEach(async () => {
  if (app !== undefined) {
    await app.close();
    app = undefined;
  }
});

describe('DELETE /api/todos/:id', () => {
  it('answers 204 with no body and removes the task', async () => {
    const repo = fakeRepository();
    const server = await buildApp(repo.deps);
    const response = await server.inject({ method: 'DELETE', url: `/api/todos/${KNOWN_ID}` });
    expect(response.statusCode).toBe(204);
    expect(response.body).toBe('');
    expect(repo.calls).toEqual([KNOWN_ID]);
    expect(repo.rows.has(KNOWN_ID)).toBe(false);
  });

  it('answers 404 not_found for an unknown id', async () => {
    const repo = fakeRepository();
    const server = await buildApp(repo.deps);
    const response = await server.inject({ method: 'DELETE', url: `/api/todos/${UNKNOWN_ID}` });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: 'not_found', message: TODO_DELETE_MESSAGES.notFound });
    expect(repo.calls).toEqual([UNKNOWN_ID]);
  });

  it('answers 404 the second time the same task is deleted', async () => {
    const repo = fakeRepository();
    const server = await buildApp(repo.deps);
    const first = await server.inject({ method: 'DELETE', url: `/api/todos/${KNOWN_ID}` });
    const second = await server.inject({ method: 'DELETE', url: `/api/todos/${KNOWN_ID}` });
    expect(first.statusCode).toBe(204);
    expect(second.statusCode).toBe(404);
    expect(second.json()).toEqual({ error: 'not_found', message: TODO_DELETE_MESSAGES.notFound });
  });

  it('answers 404 for an id that is not a UUID without touching the database', async () => {
    const repo = fakeRepository();
    const server = await buildApp(repo.deps);
    const response = await server.inject({ method: 'DELETE', url: '/api/todos/not-a-task' });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: 'not_found', message: TODO_DELETE_MESSAGES.notFound });
    expect(repo.calls).toEqual([]);
  });

  it('answers 500 internal_error when the database fails', async () => {
    const repo = fakeRepository({ fail: true });
    const server = await buildApp(repo.deps);
    const response = await server.inject({ method: 'DELETE', url: `/api/todos/${KNOWN_ID}` });
    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ error: 'internal_error', message: TODO_DELETE_MESSAGES.failed });
  });
});

describe('isTodoId', () => {
  it('accepts a UUID in either case', () => {
    expect(isTodoId(KNOWN_ID)).toBe(true);
    expect(isTodoId(KNOWN_ID.toUpperCase())).toBe(true);
  });

  it('rejects anything else', () => {
    expect(isTodoId('')).toBe(false);
    expect(isTodoId('task-one')).toBe(false);
    expect(isTodoId(undefined)).toBe(false);
    expect(isTodoId(`${KNOWN_ID}x`)).toBe(false);
  });
});

import { describe, it, expect, afterEach } from 'vitest';
import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import type { Todo } from '../../models/todo.js';
import {
  TODO_DONE_MESSAGES,
  checkSetTodoDoneBody,
  registerSetTodoDoneRoute,
  todoDonePath,
} from './set-todo-done.js';
import type { TodoDoneDeps } from './set-todo-done.js';

const KNOWN_ID = '3f2b8c1e-4d5a-4b6c-9e7f-1a2b3c4d5e6f';

function sampleTodo(done: boolean): Todo {
  return {
    id: KNOWN_ID,
    title: 'Buy oat milk',
    done,
    createdAt: '2024-05-01T09:00:00.000Z',
    updatedAt: '2024-05-02T10:30:00.000Z',
  };
}

interface Call {
  id: string;
  done: boolean;
}

function fakeRepository(behaviour: (id: string, done: boolean) => Promise<Todo | null>): {
  deps: TodoDoneDeps;
  calls: Call[];
} {
  const calls: Call[] = [];
  return {
    calls,
    deps: {
      repository: {
        setDone: async (id: string, done: boolean): Promise<Todo | null> => {
          calls.push({ id, done });
          return behaviour(id, done);
        },
      },
    },
  };
}

let app: FastifyInstance | null = null;

async function build(deps: TodoDoneDeps): Promise<FastifyInstance> {
  const instance = Fastify({ logger: false });
  registerSetTodoDoneRoute(instance, deps);
  await instance.ready();
  app = instance;
  return instance;
}

afterEach(async () => {
  if (app !== null) {
    await app.close();
    app = null;
  }
});

describe('checkSetTodoDoneBody', () => {
  it('accepts true and false', () => {
    expect(checkSetTodoDoneBody({ done: true })).toEqual({ ok: true, done: true });
    expect(checkSetTodoDoneBody({ done: false })).toEqual({ ok: true, done: false });
  });

  it('rejects a body that is not an object', () => {
    expect(checkSetTodoDoneBody(undefined)).toEqual({ ok: false, message: TODO_DONE_MESSAGES.notObject });
    expect(checkSetTodoDoneBody(null)).toEqual({ ok: false, message: TODO_DONE_MESSAGES.notObject });
    expect(checkSetTodoDoneBody([true])).toEqual({ ok: false, message: TODO_DONE_MESSAGES.notObject });
    expect(checkSetTodoDoneBody('true')).toEqual({ ok: false, message: TODO_DONE_MESSAGES.notObject });
  });

  it('rejects a missing or non-boolean done', () => {
    expect(checkSetTodoDoneBody({})).toEqual({ ok: false, message: TODO_DONE_MESSAGES.doneNotBoolean });
    expect(checkSetTodoDoneBody({ done: 'yes' })).toEqual({ ok: false, message: TODO_DONE_MESSAGES.doneNotBoolean });
    expect(checkSetTodoDoneBody({ done: 1 })).toEqual({ ok: false, message: TODO_DONE_MESSAGES.doneNotBoolean });
  });

  it('rejects unknown fields', () => {
    expect(checkSetTodoDoneBody({ done: true, title: 'Sneaky' })).toEqual({
      ok: false,
      message: 'Unknown field "title".',
    });
  });
});

describe('todoDonePath', () => {
  it('builds the address of one todo', () => {
    expect(todoDonePath(KNOWN_ID)).toBe(`/api/todos/${KNOWN_ID}/done`);
  });
});

describe('PATCH /api/todos/:id/done', () => {
  it('marks a todo done and returns it', async () => {
    const fake = fakeRepository(async (_id: string, done: boolean) => sampleTodo(done));
    const server = await build(fake.deps);
    const response = await server.inject({ method: 'PATCH', url: todoDonePath(KNOWN_ID), payload: { done: true } });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(sampleTodo(true));
    expect(fake.calls).toEqual([{ id: KNOWN_ID, done: true }]);
  });

  it('marks a todo not done and returns it', async () => {
    const fake = fakeRepository(async (_id: string, done: boolean) => sampleTodo(done));
    const server = await build(fake.deps);
    const response = await server.inject({ method: 'PATCH', url: todoDonePath(KNOWN_ID), payload: { done: false } });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(sampleTodo(false));
    expect(fake.calls).toEqual([{ id: KNOWN_ID, done: false }]);
  });

  it('answers 400 when done is missing', async () => {
    const fake = fakeRepository(async () => sampleTodo(true));
    const server = await build(fake.deps);
    const response = await server.inject({ method: 'PATCH', url: todoDonePath(KNOWN_ID), payload: {} });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'validation_failed', message: TODO_DONE_MESSAGES.doneNotBoolean });
    expect(fake.calls).toEqual([]);
  });

  it('answers 400 when done is not a boolean', async () => {
    const fake = fakeRepository(async () => sampleTodo(true));
    const server = await build(fake.deps);
    const response = await server.inject({ method: 'PATCH', url: todoDonePath(KNOWN_ID), payload: { done: 'true' } });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'validation_failed', message: TODO_DONE_MESSAGES.doneNotBoolean });
    expect(fake.calls).toEqual([]);
  });

  it('answers 400 for an unknown field', async () => {
    const fake = fakeRepository(async () => sampleTodo(true));
    const server = await build(fake.deps);
    const response = await server.inject({
      method: 'PATCH',
      url: todoDonePath(KNOWN_ID),
      payload: { done: true, title: 'Other words' },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'validation_failed', message: 'Unknown field "title".' });
    expect(fake.calls).toEqual([]);
  });

  it('answers 400 for a JSON array body', async () => {
    const fake = fakeRepository(async () => sampleTodo(true));
    const server = await build(fake.deps);
    const response = await server.inject({
      method: 'PATCH',
      url: todoDonePath(KNOWN_ID),
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify([true]),
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'validation_failed', message: TODO_DONE_MESSAGES.notObject });
    expect(fake.calls).toEqual([]);
  });

  it('answers 404 for an unknown id', async () => {
    const fake = fakeRepository(async () => null);
    const server = await build(fake.deps);
    const response = await server.inject({ method: 'PATCH', url: todoDonePath(KNOWN_ID), payload: { done: true } });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: 'not_found', message: TODO_DONE_MESSAGES.notFound });
  });

  it('answers 404 for a malformed id the database rejects', async () => {
    const fake = fakeRepository(async () => {
      throw Object.assign(new Error('Inconsistent column data'), { code: 'P2023' });
    });
    const server = await build(fake.deps);
    const response = await server.inject({ method: 'PATCH', url: todoDonePath('not-a-uuid'), payload: { done: true } });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: 'not_found', message: TODO_DONE_MESSAGES.notFound });
  });

  it('answers 500 without a stack trace when the database fails', async () => {
    const fake = fakeRepository(async () => {
      throw new Error('connection refused');
    });
    const server = await build(fake.deps);
    const response = await server.inject({ method: 'PATCH', url: todoDonePath(KNOWN_ID), payload: { done: true } });
    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ error: 'internal_error', message: TODO_DONE_MESSAGES.internal });
    expect(response.body).not.toContain('connection refused');
  });

  it('answers 413 for a body over 16 KB', async () => {
    const fake = fakeRepository(async () => sampleTodo(true));
    const server = await build(fake.deps);
    const response = await server.inject({
      method: 'PATCH',
      url: todoDonePath(KNOWN_ID),
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ done: true, padding: 'x'.repeat(17 * 1024) }),
    });
    expect(response.statusCode).toBe(413);
    expect(fake.calls).toEqual([]);
  });
});

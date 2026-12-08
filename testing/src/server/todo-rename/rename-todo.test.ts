import { describe, it, expect } from 'vitest';
import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import type { Todo } from '../../models/todo.js';
import { TODO_TITLE_MAX_LENGTH, TODO_TITLE_MESSAGES } from '../../models/todo-validation.js';
import {
  RENAME_MESSAGES,
  TODO_ITEM_PATH,
  isTodoId,
  parseTodoPatch,
  registerTodoRenameRoutesWith,
} from './rename-todo.js';
import type { TodoRenameDeps } from './rename-todo.js';

const KNOWN_ID = '3f2a6c1e-8b4d-4e2a-9c1f-0a1b2c3d4e5f';
const MISSING_ID = '9e8d7c6b-5a4f-4e3d-8c2b-1a0f9e8d7c6b';

interface FakeRepository {
  repository: TodoRenameDeps['repository'];
  todos: Map<string, Todo>;
  calls: { rename: number; setDone: number };
}

function fakeRepository(failing = false): FakeRepository {
  const todos = new Map<string, Todo>();
  todos.set(KNOWN_ID, {
    id: KNOWN_ID,
    title: 'Buy oat milk',
    done: true,
    createdAt: '2024-05-01T09:00:00.000Z',
    updatedAt: '2024-05-01T09:00:00.000Z',
  });
  const calls = { rename: 0, setDone: 0 };
  const repository: TodoRenameDeps['repository'] = {
    async rename(id: string, title: string): Promise<Todo | null> {
      calls.rename += 1;
      if (failing) {
        throw new Error('database is down');
      }
      const existing = todos.get(id);
      if (existing === undefined) {
        return null;
      }
      const updated: Todo = { ...existing, title, updatedAt: '2024-05-02T10:00:00.000Z' };
      todos.set(id, updated);
      return updated;
    },
    async setDone(id: string, done: boolean): Promise<Todo | null> {
      calls.setDone += 1;
      if (failing) {
        throw new Error('database is down');
      }
      const existing = todos.get(id);
      if (existing === undefined) {
        return null;
      }
      const updated: Todo = { ...existing, done, updatedAt: '2024-05-02T10:00:00.000Z' };
      todos.set(id, updated);
      return updated;
    },
  };
  return { repository, todos, calls };
}

async function buildApp(fake: FakeRepository): Promise<FastifyInstance> {
  const app = Fastify();
  registerTodoRenameRoutesWith(app, { repository: fake.repository });
  await app.ready();
  return app;
}

describe('parseTodoPatch', () => {
  it('accepts a title and trims it', () => {
    expect(parseTodoPatch({ title: '  Walk the dog  ' })).toEqual({ ok: true, patch: { title: 'Walk the dog' } });
  });

  it('accepts a done state', () => {
    expect(parseTodoPatch({ done: false })).toEqual({ ok: true, patch: { done: false } });
  });

  it('rejects a body that is not an object', () => {
    expect(parseTodoPatch(null)).toEqual({ ok: false, message: RENAME_MESSAGES.notObject });
    expect(parseTodoPatch(['title'])).toEqual({ ok: false, message: RENAME_MESSAGES.notObject });
  });

  it('rejects an empty object', () => {
    expect(parseTodoPatch({})).toEqual({ ok: false, message: RENAME_MESSAGES.nothingToChange });
  });

  it('rejects unknown fields', () => {
    expect(parseTodoPatch({ title: 'Walk the dog', priority: 'high' })).toEqual({
      ok: false,
      message: 'Unknown field: priority',
    });
  });

  it('rejects a whitespace-only title', () => {
    expect(parseTodoPatch({ title: '   ' })).toEqual({ ok: false, message: TODO_TITLE_MESSAGES.empty });
  });
});

describe('isTodoId', () => {
  it('accepts a UUID and rejects anything else', () => {
    expect(isTodoId(KNOWN_ID)).toBe(true);
    expect(isTodoId('not-an-id')).toBe(false);
  });
});

describe('PATCH /api/todos/:id', () => {
  it('renames the task, saves the trimmed title and leaves done unchanged', async () => {
    const fake = fakeRepository();
    const app = await buildApp(fake);
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/todos/${KNOWN_ID}`,
      payload: { title: '  Buy almond milk  ' },
    });
    expect(response.statusCode).toBe(200);
    const body: unknown = response.json();
    expect(body).toEqual({
      id: KNOWN_ID,
      title: 'Buy almond milk',
      done: true,
      createdAt: '2024-05-01T09:00:00.000Z',
      updatedAt: '2024-05-02T10:00:00.000Z',
    });
    expect(fake.todos.get(KNOWN_ID)?.title).toBe('Buy almond milk');
    expect(fake.calls.setDone).toBe(0);
    await app.close();
  });

  it('sets the done state', async () => {
    const fake = fakeRepository();
    const app = await buildApp(fake);
    const response = await app.inject({ method: 'PATCH', url: `/api/todos/${KNOWN_ID}`, payload: { done: false } });
    expect(response.statusCode).toBe(200);
    expect(fake.todos.get(KNOWN_ID)?.done).toBe(false);
    expect(fake.calls.rename).toBe(0);
    await app.close();
  });

  it('answers 400 for a blank title and saves nothing', async () => {
    const fake = fakeRepository();
    const app = await buildApp(fake);
    const response = await app.inject({ method: 'PATCH', url: `/api/todos/${KNOWN_ID}`, payload: { title: '   ' } });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'validation_failed', message: TODO_TITLE_MESSAGES.empty });
    expect(fake.calls.rename).toBe(0);
    expect(fake.todos.get(KNOWN_ID)?.title).toBe('Buy oat milk');
    await app.close();
  });

  it('answers 400 for a title that is too long', async () => {
    const fake = fakeRepository();
    const app = await buildApp(fake);
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/todos/${KNOWN_ID}`,
      payload: { title: 'a'.repeat(TODO_TITLE_MAX_LENGTH + 1) },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'validation_failed', message: TODO_TITLE_MESSAGES.tooLong });
    await app.close();
  });

  it('answers 400 for unknown fields', async () => {
    const fake = fakeRepository();
    const app = await buildApp(fake);
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/todos/${KNOWN_ID}`,
      payload: { title: 'Walk the dog', dueDate: 'tomorrow' },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'validation_failed', message: 'Unknown field: dueDate' });
    expect(fake.calls.rename).toBe(0);
    await app.close();
  });

  it('answers 400 for a done state that is not a boolean', async () => {
    const fake = fakeRepository();
    const app = await buildApp(fake);
    const response = await app.inject({ method: 'PATCH', url: `/api/todos/${KNOWN_ID}`, payload: { done: 'yes' } });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'validation_failed', message: RENAME_MESSAGES.doneNotBoolean });
    await app.close();
  });

  it('answers 400 for malformed JSON', async () => {
    const fake = fakeRepository();
    const app = await buildApp(fake);
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/todos/${KNOWN_ID}`,
      headers: { 'content-type': 'application/json' },
      payload: '{"title": ',
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'validation_failed', message: RENAME_MESSAGES.invalidJson });
    await app.close();
  });

  it('answers 404 for an unknown id', async () => {
    const fake = fakeRepository();
    const app = await buildApp(fake);
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/todos/${MISSING_ID}`,
      payload: { title: 'Walk the dog' },
    });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: 'not_found', message: RENAME_MESSAGES.notFound });
    await app.close();
  });

  it('answers 404 for a malformed id without touching the database', async () => {
    const fake = fakeRepository();
    const app = await buildApp(fake);
    const response = await app.inject({
      method: 'PATCH',
      url: '/api/todos/not-a-task',
      payload: { title: 'Walk the dog' },
    });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: 'not_found', message: RENAME_MESSAGES.notFound });
    expect(fake.calls.rename).toBe(0);
    await app.close();
  });

  it('answers 500 without a stack trace when the database fails', async () => {
    const fake = fakeRepository(true);
    const app = await buildApp(fake);
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/todos/${KNOWN_ID}`,
      payload: { title: 'Walk the dog' },
    });
    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ error: 'internal_error', message: RENAME_MESSAGES.internal });
    expect(response.body.includes('database is down')).toBe(false);
    await app.close();
  });

  it('does not register the route twice', async () => {
    const fake = fakeRepository();
    const app = Fastify();
    registerTodoRenameRoutesWith(app, { repository: fake.repository });
    expect(() => registerTodoRenameRoutesWith(app, { repository: fake.repository })).not.toThrow();
    await app.ready();
    expect(app.hasRoute({ method: 'PATCH', url: TODO_ITEM_PATH })).toBe(true);
    await app.close();
  });
});

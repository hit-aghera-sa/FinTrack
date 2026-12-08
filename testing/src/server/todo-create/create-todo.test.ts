import { describe, it, expect } from 'vitest';
import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import type { ApiErrorBody } from '../../models/api-error.js';
import type { CreateTodoInput, Todo } from '../../models/todo.js';
import { TODO_TITLE_MAX_LENGTH, TODO_TITLE_MESSAGES } from '../../models/todo-validation.js';
import {
  TODOS_COLLECTION_PATH,
  TODO_CREATE_BODY_LIMIT,
  TODO_CREATE_MESSAGES,
  checkCreateTodoBody,
  registerCreateTodoRoute,
} from './create-todo.js';

interface FakeRepository {
  created: CreateTodoInput[];
  create(input: CreateTodoInput): Promise<Todo>;
}

function fakeRepository(): FakeRepository {
  const created: CreateTodoInput[] = [];
  return {
    created,
    async create(input: CreateTodoInput): Promise<Todo> {
      created.push(input);
      return {
        id: '6f1c2b3a-0d4e-4f5a-8b6c-7d8e9f0a1b2c',
        title: input.title,
        done: false,
        createdAt: '2024-05-01T10:00:00.000Z',
        updatedAt: '2024-05-01T10:00:00.000Z',
      };
    },
  };
}

async function buildApp(repository: Pick<FakeRepository, 'create'>): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  await registerCreateTodoRoute(app, { repository });
  await app.ready();
  return app;
}

describe('POST /api/todos', () => {
  it('creates a task with the trimmed title and answers 201', async () => {
    const repo = fakeRepository();
    const app = await buildApp(repo);
    const response = await app.inject({
      method: 'POST',
      url: TODOS_COLLECTION_PATH,
      payload: { title: '  Buy milk  ' },
    });
    expect(response.statusCode).toBe(201);
    const body = response.json() as Todo;
    expect(body.title).toBe('Buy milk');
    expect(body.done).toBe(false);
    expect(typeof body.id).toBe('string');
    expect(body.createdAt).toBe('2024-05-01T10:00:00.000Z');
    expect(repo.created).toEqual([{ title: 'Buy milk' }]);
    await app.close();
  });

  it('rejects a whitespace-only title with 400 and saves nothing', async () => {
    const repo = fakeRepository();
    const app = await buildApp(repo);
    const response = await app.inject({ method: 'POST', url: TODOS_COLLECTION_PATH, payload: { title: '   ' } });
    expect(response.statusCode).toBe(400);
    const body = response.json() as ApiErrorBody;
    expect(body.error).toBe('validation_failed');
    expect(body.message).toBe(TODO_TITLE_MESSAGES.empty);
    expect(repo.created).toHaveLength(0);
    await app.close();
  });

  it('rejects a missing title with 400', async () => {
    const repo = fakeRepository();
    const app = await buildApp(repo);
    const response = await app.inject({ method: 'POST', url: TODOS_COLLECTION_PATH, payload: {} });
    expect(response.statusCode).toBe(400);
    expect((response.json() as ApiErrorBody).error).toBe('validation_failed');
    expect(repo.created).toHaveLength(0);
    await app.close();
  });

  it('rejects a title that is not text with 400', async () => {
    const repo = fakeRepository();
    const app = await buildApp(repo);
    const response = await app.inject({ method: 'POST', url: TODOS_COLLECTION_PATH, payload: { title: 5 } });
    expect(response.statusCode).toBe(400);
    const body = response.json() as ApiErrorBody;
    expect(body.error).toBe('validation_failed');
    expect(body.message).toBe(TODO_TITLE_MESSAGES.notText);
    expect(repo.created).toHaveLength(0);
    await app.close();
  });

  it('rejects a title longer than the limit with 400', async () => {
    const repo = fakeRepository();
    const app = await buildApp(repo);
    const response = await app.inject({
      method: 'POST',
      url: TODOS_COLLECTION_PATH,
      payload: { title: 'a'.repeat(TODO_TITLE_MAX_LENGTH + 1) },
    });
    expect(response.statusCode).toBe(400);
    expect((response.json() as ApiErrorBody).message).toBe(TODO_TITLE_MESSAGES.tooLong);
    expect(repo.created).toHaveLength(0);
    await app.close();
  });

  it('accepts a title exactly at the limit', async () => {
    const repo = fakeRepository();
    const app = await buildApp(repo);
    const title = 'b'.repeat(TODO_TITLE_MAX_LENGTH);
    const response = await app.inject({ method: 'POST', url: TODOS_COLLECTION_PATH, payload: { title } });
    expect(response.statusCode).toBe(201);
    expect(repo.created).toEqual([{ title }]);
    await app.close();
  });

  it('rejects unknown fields with 400', async () => {
    const repo = fakeRepository();
    const app = await buildApp(repo);
    const response = await app.inject({
      method: 'POST',
      url: TODOS_COLLECTION_PATH,
      payload: { title: 'Water plants', done: true },
    });
    expect(response.statusCode).toBe(400);
    const body = response.json() as ApiErrorBody;
    expect(body.error).toBe('validation_failed');
    expect(body.message).toBe('Unknown field: done');
    expect(repo.created).toHaveLength(0);
    await app.close();
  });

  it('rejects a body that is a JSON array with 400', async () => {
    const repo = fakeRepository();
    const app = await buildApp(repo);
    const response = await app.inject({
      method: 'POST',
      url: TODOS_COLLECTION_PATH,
      headers: { 'content-type': 'application/json' },
      payload: '["Water plants"]',
    });
    expect(response.statusCode).toBe(400);
    expect((response.json() as ApiErrorBody).message).toBe(TODO_CREATE_MESSAGES.notObject);
    await app.close();
  });

  it('answers malformed JSON with a 400 error body', async () => {
    const repo = fakeRepository();
    const app = await buildApp(repo);
    const response = await app.inject({
      method: 'POST',
      url: TODOS_COLLECTION_PATH,
      headers: { 'content-type': 'application/json' },
      payload: '{"title": ',
    });
    expect(response.statusCode).toBe(400);
    const body = response.json() as ApiErrorBody;
    expect(body.error).toBe('validation_failed');
    expect(typeof body.message).toBe('string');
    expect(repo.created).toHaveLength(0);
    await app.close();
  });

  it('refuses a body over 16 KB with 413', async () => {
    const repo = fakeRepository();
    const app = await buildApp(repo);
    const response = await app.inject({
      method: 'POST',
      url: TODOS_COLLECTION_PATH,
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ title: 'c'.repeat(TODO_CREATE_BODY_LIMIT + 10) }),
    });
    expect(response.statusCode).toBe(413);
    const body = response.json() as ApiErrorBody;
    expect(body.error).toBe('validation_failed');
    expect(body.message).toBe(TODO_CREATE_MESSAGES.tooLarge);
    expect(repo.created).toHaveLength(0);
    await app.close();
  });

  it('answers 500 with the error body and no stack when saving fails', async () => {
    const failing = {
      async create(_input: CreateTodoInput): Promise<Todo> {
        throw new Error('database unreachable at secret-host');
      },
    };
    const app = await buildApp(failing);
    const response = await app.inject({
      method: 'POST',
      url: TODOS_COLLECTION_PATH,
      payload: { title: 'Call the plumber' },
    });
    expect(response.statusCode).toBe(500);
    const body = response.json() as ApiErrorBody;
    expect(body).toEqual({ error: 'internal_error', message: TODO_CREATE_MESSAGES.internal });
    expect(response.body).not.toContain('secret-host');
    expect(response.body).not.toContain('stack');
    await app.close();
  });
});

describe('checkCreateTodoBody', () => {
  it('accepts an object with a valid title and trims it', () => {
    expect(checkCreateTodoBody({ title: '  Read a book ' })).toEqual({ ok: true, input: { title: 'Read a book' } });
  });

  it('rejects null, strings and arrays', () => {
    expect(checkCreateTodoBody(null).ok).toBe(false);
    expect(checkCreateTodoBody('Read a book').ok).toBe(false);
    expect(checkCreateTodoBody(['Read a book']).ok).toBe(false);
  });

  it('names every unknown field', () => {
    expect(checkCreateTodoBody({ title: 'Read', note: 'x', tag: 'y' })).toEqual({
      ok: false,
      message: 'Unknown field: note, tag',
    });
  });
});

import { afterEach, describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import { createInMemoryTaskRepository } from '../../db/in-memory-task-repository.js';
import {
  TASK_TITLE_BLANK_MESSAGE,
  TASK_TITLE_MAX_LENGTH,
  TASK_TITLE_NOT_TEXT_MESSAGE,
  TASK_TITLE_TOO_LONG_MESSAGE,
} from '../../models/task.js';
import type { Task, TaskDto } from '../../models/task.js';
import type { TaskRepository } from '../../models/task-repository.js';
import {
  TASK_EDIT_DONE_MESSAGE,
  TASK_EDIT_EMPTY_MESSAGE,
  TASK_EDIT_INTERNAL_MESSAGE,
  TASK_NOT_FOUND_MESSAGE,
  parseTaskEditBody,
  registerTaskEditRoutes,
  unknownFieldMessage,
} from './routes.js';

const FIRST_ID = '11111111-1111-4111-8111-111111111111';
const SECOND_ID = '22222222-2222-4222-8222-222222222222';
const MISSING_ID = '33333333-3333-4333-8333-333333333333';

function seedTasks(): Task[] {
  return [
    { id: FIRST_ID, title: 'Buy groceries', done: true, createdAt: new Date('2024-01-01T09:00:00.000Z') },
    { id: SECOND_ID, title: 'Call the plumber', done: false, createdAt: new Date('2024-01-02T09:00:00.000Z') },
  ];
}

let app: FastifyInstance | null = null;

async function buildApp(repository: TaskRepository): Promise<FastifyInstance> {
  const instance = Fastify();
  app = instance;
  await registerTaskEditRoutes(instance, { repository });
  await instance.ready();
  return instance;
}

afterEach(async () => {
  if (app !== null) {
    await app.close();
    app = null;
  }
});

describe('parseTaskEditBody', () => {
  it('accepts a title and trims it', () => {
    expect(parseTaskEditBody({ title: '  Water plants  ' })).toEqual({ ok: true, changes: { title: 'Water plants' } });
  });

  it('rejects a body with no fields', () => {
    expect(parseTaskEditBody({})).toEqual({ ok: false, error: TASK_EDIT_EMPTY_MESSAGE });
  });

  it('rejects unknown fields', () => {
    expect(parseTaskEditBody({ title: 'Read a book', priority: 'high' })).toEqual({
      ok: false,
      error: unknownFieldMessage('priority'),
    });
  });

  it('rejects a done value that is not a boolean', () => {
    expect(parseTaskEditBody({ done: 'yes' })).toEqual({ ok: false, error: TASK_EDIT_DONE_MESSAGE });
  });
});

describe('PATCH /api/tasks/:id', () => {
  it('updates the title, trims it and keeps done and position', async () => {
    const repository = createInMemoryTaskRepository(seedTasks());
    const server = await buildApp(repository);

    const response = await server.inject({
      method: 'PATCH',
      url: `/api/tasks/${FIRST_ID}`,
      payload: { title: '  Buy fruit and bread  ' },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<TaskDto>();
    expect(body).toEqual({
      id: FIRST_ID,
      title: 'Buy fruit and bread',
      done: true,
      createdAt: '2024-01-01T09:00:00.000Z',
      updatedAt: expect.any(String),
    });
    const all = await repository.listAll();
    expect(all.map((task: Task) => task.id)).toEqual([FIRST_ID, SECOND_ID]);
    expect(all[0]?.title).toBe('Buy fruit and bread');
  });

  it('rejects a blank title with 400 and leaves the task unchanged', async () => {
    const repository = createInMemoryTaskRepository(seedTasks());
    const server = await buildApp(repository);

    const response = await server.inject({ method: 'PATCH', url: `/api/tasks/${SECOND_ID}`, payload: { title: '   ' } });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: TASK_TITLE_BLANK_MESSAGE });
    const all = await repository.listAll();
    expect(all[1]?.title).toBe('Call the plumber');
  });

  it('rejects a title that is too long', async () => {
    const server = await buildApp(createInMemoryTaskRepository(seedTasks()));

    const response = await server.inject({
      method: 'PATCH',
      url: `/api/tasks/${SECOND_ID}`,
      payload: { title: 'x'.repeat(TASK_TITLE_MAX_LENGTH + 1) },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: TASK_TITLE_TOO_LONG_MESSAGE });
  });

  it('rejects a title that is not text', async () => {
    const server = await buildApp(createInMemoryTaskRepository(seedTasks()));

    const response = await server.inject({ method: 'PATCH', url: `/api/tasks/${SECOND_ID}`, payload: { title: 42 } });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: TASK_TITLE_NOT_TEXT_MESSAGE });
  });

  it('rejects an empty body and unknown fields', async () => {
    const server = await buildApp(createInMemoryTaskRepository(seedTasks()));

    const empty = await server.inject({ method: 'PATCH', url: `/api/tasks/${SECOND_ID}`, payload: {} });
    expect(empty.statusCode).toBe(400);
    expect(empty.json()).toEqual({ error: TASK_EDIT_EMPTY_MESSAGE });

    const unknown = await server.inject({
      method: 'PATCH',
      url: `/api/tasks/${SECOND_ID}`,
      payload: { title: 'Call the plumber today', dueDate: 'tomorrow' },
    });
    expect(unknown.statusCode).toBe(400);
    expect(unknown.json()).toEqual({ error: unknownFieldMessage('dueDate') });
  });

  it('answers 404 for an unknown id', async () => {
    const server = await buildApp(createInMemoryTaskRepository(seedTasks()));

    const response = await server.inject({ method: 'PATCH', url: `/api/tasks/${MISSING_ID}`, payload: { title: 'Walk the dog' } });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: TASK_NOT_FOUND_MESSAGE });
  });

  it('answers 404 for a malformed id', async () => {
    const server = await buildApp(createInMemoryTaskRepository(seedTasks()));

    const response = await server.inject({ method: 'PATCH', url: '/api/tasks/not-a-task', payload: { title: 'Walk the dog' } });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: TASK_NOT_FOUND_MESSAGE });
  });

  it('sets done when asked, keeping the title', async () => {
    const server = await buildApp(createInMemoryTaskRepository(seedTasks()));

    const response = await server.inject({ method: 'PATCH', url: `/api/tasks/${SECOND_ID}`, payload: { done: true } });

    expect(response.statusCode).toBe(200);
    expect(response.json<TaskDto>()).toMatchObject({ id: SECOND_ID, title: 'Call the plumber', done: true });
  });

  it('answers a generic 500 when the repository fails', async () => {
    const base = createInMemoryTaskRepository(seedTasks());
    const failing: TaskRepository = {
      listAll: base.listAll,
      create: base.create,
      setDone: base.setDone,
      delete: base.delete,
      updateTitle: async (): Promise<Task | null> => {
        throw new Error('database unavailable');
      },
    };
    const server = await buildApp(failing);

    const response = await server.inject({ method: 'PATCH', url: `/api/tasks/${FIRST_ID}`, payload: { title: 'Buy milk' } });

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ error: TASK_EDIT_INTERNAL_MESSAGE });
  });

  it('skips registration when the route already exists', async () => {
    const repository = createInMemoryTaskRepository(seedTasks());
    const server = await buildApp(repository);

    await expect(registerTaskEditRoutes(server, { repository })).resolves.toBeUndefined();
  });
});

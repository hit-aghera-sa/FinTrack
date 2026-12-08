import { describe, it, expect, afterEach } from 'vitest';
import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import {
  registerTaskCreateRoutes,
  TASK_CREATE_ROUTE,
  TASK_SAVE_FAILED_MESSAGE,
  unknownCreateFieldMessage,
} from './routes.js';
import { createInMemoryTaskRepository } from '../../db/in-memory-task-repository.js';
import {
  TASK_TITLE_BLANK_MESSAGE,
  TASK_TITLE_MAX_LENGTH,
  TASK_TITLE_NOT_TEXT_MESSAGE,
  TASK_TITLE_TOO_LONG_MESSAGE,
} from '../../models/task.js';
import type { CreateTaskInput, Task, TaskDto } from '../../models/task.js';
import type { TaskRepository } from '../../models/task-repository.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let app: FastifyInstance | null = null;

async function buildApp(repository: TaskRepository): Promise<FastifyInstance> {
  const instance = Fastify({ logger: false });
  await registerTaskCreateRoutes(instance, { repository });
  await instance.ready();
  app = instance;
  return instance;
}

function failingRepository(): TaskRepository {
  return {
    async listAll(): Promise<Task[]> {
      throw new Error('database offline at internal-host');
    },
    async create(_input: CreateTaskInput): Promise<Task> {
      throw new Error('database offline at internal-host');
    },
    async updateTitle(_id: string, _title: string): Promise<Task | null> {
      throw new Error('database offline at internal-host');
    },
    async setDone(_id: string, _done: boolean): Promise<Task | null> {
      throw new Error('database offline at internal-host');
    },
    async delete(_id: string): Promise<boolean> {
      throw new Error('database offline at internal-host');
    },
  };
}

afterEach(async () => {
  if (app !== null) {
    await app.close();
    app = null;
  }
});

describe('POST /api/tasks', () => {
  it('creates a task with a trimmed title and answers 201 with the saved task', async () => {
    const repository = createInMemoryTaskRepository();
    const server = await buildApp(repository);

    const response = await server.inject({
      method: 'POST',
      url: TASK_CREATE_ROUTE,
      payload: { title: '  Buy oat milk  ' },
    });

    expect(response.statusCode).toBe(201);
    const body = response.json<TaskDto>();
    expect(body.title).toBe('Buy oat milk');
    expect(body.done).toBe(false);
    expect(body.id).toMatch(UUID_PATTERN);
    expect(new Date(body.createdAt).toISOString()).toBe(body.createdAt);

    const stored = await repository.listAll();
    expect(stored).toHaveLength(1);
    expect(stored[0]?.id).toBe(body.id);
    expect(stored[0]?.title).toBe('Buy oat milk');
  });

  it('keeps tasks in creation order', async () => {
    const repository = createInMemoryTaskRepository();
    const server = await buildApp(repository);

    await server.inject({ method: 'POST', url: TASK_CREATE_ROUTE, payload: { title: 'Water the plants' } });
    await server.inject({ method: 'POST', url: TASK_CREATE_ROUTE, payload: { title: 'Call the bank' } });

    const stored = await repository.listAll();
    expect(stored.map((task: Task) => task.title)).toEqual(['Water the plants', 'Call the bank']);
  });

  it('rejects a blank title with 400 and saves nothing', async () => {
    const repository = createInMemoryTaskRepository();
    const server = await buildApp(repository);

    const response = await server.inject({ method: 'POST', url: TASK_CREATE_ROUTE, payload: { title: '' } });

    expect(response.statusCode).toBe(400);
    expect(response.json<{ error: string }>().error).toBe(TASK_TITLE_BLANK_MESSAGE);
    expect(await repository.listAll()).toHaveLength(0);
  });

  it('rejects a whitespace-only title with 400', async () => {
    const repository = createInMemoryTaskRepository();
    const server = await buildApp(repository);

    const response = await server.inject({ method: 'POST', url: TASK_CREATE_ROUTE, payload: { title: '   \t  ' } });

    expect(response.statusCode).toBe(400);
    expect(response.json<{ error: string }>().error).toBe(TASK_TITLE_BLANK_MESSAGE);
    expect(await repository.listAll()).toHaveLength(0);
  });

  it('accepts a title of exactly the maximum length', async () => {
    const repository = createInMemoryTaskRepository();
    const server = await buildApp(repository);
    const title = 'a'.repeat(TASK_TITLE_MAX_LENGTH);

    const response = await server.inject({ method: 'POST', url: TASK_CREATE_ROUTE, payload: { title } });

    expect(response.statusCode).toBe(201);
    expect(response.json<TaskDto>().title).toBe(title);
  });

  it('rejects a title longer than the maximum length with 400', async () => {
    const repository = createInMemoryTaskRepository();
    const server = await buildApp(repository);

    const response = await server.inject({
      method: 'POST',
      url: TASK_CREATE_ROUTE,
      payload: { title: 'a'.repeat(TASK_TITLE_MAX_LENGTH + 1) },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json<{ error: string }>().error).toBe(TASK_TITLE_TOO_LONG_MESSAGE);
    expect(await repository.listAll()).toHaveLength(0);
  });

  it('rejects a body without a title with 400 and an error message', async () => {
    const repository = createInMemoryTaskRepository();
    const server = await buildApp(repository);

    const response = await server.inject({ method: 'POST', url: TASK_CREATE_ROUTE, payload: {} });

    expect(response.statusCode).toBe(400);
    const body = response.json<{ error: unknown }>();
    expect(typeof body.error).toBe('string');
    expect(await repository.listAll()).toHaveLength(0);
  });

  it('rejects a title that is not text with 400', async () => {
    const repository = createInMemoryTaskRepository();
    const server = await buildApp(repository);

    const response = await server.inject({
      method: 'POST',
      url: TASK_CREATE_ROUTE,
      payload: { title: { text: 'Buy bread' } },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json<{ error: string }>().error).toBe(TASK_TITLE_NOT_TEXT_MESSAGE);
    expect(await repository.listAll()).toHaveLength(0);
  });

  it('refuses any field besides the title (a task holds only its title) and saves nothing', async () => {
    const repository = createInMemoryTaskRepository();
    const server = await buildApp(repository);

    for (const extra of [{ description: 'Two litres' }, { dueDate: '2030-01-01' }, { priority: 'high' }]) {
      const response = await server.inject({
        method: 'POST',
        url: TASK_CREATE_ROUTE,
        payload: { title: 'Buy oat milk', ...extra },
      });
      const field = Object.keys(extra)[0] ?? '';
      expect(response.statusCode).toBe(400);
      expect(response.json<{ error: string }>()).toEqual({ error: unknownCreateFieldMessage(field) });
    }
    expect(await repository.listAll()).toHaveLength(0);
  });

  it('answers a created task carrying only its title, done state and timestamps', async () => {
    const server = await buildApp(createInMemoryTaskRepository());

    const response = await server.inject({ method: 'POST', url: TASK_CREATE_ROUTE, payload: { title: 'Read' } });

    expect(response.statusCode).toBe(201);
    expect(Object.keys(response.json<TaskDto>()).sort()).toEqual(['createdAt', 'done', 'id', 'title', 'updatedAt']);
  });

  it('answers 500 with a generic message when the task cannot be stored', async () => {
    const server = await buildApp(failingRepository());

    const response = await server.inject({
      method: 'POST',
      url: TASK_CREATE_ROUTE,
      payload: { title: 'Book the dentist' },
    });

    expect(response.statusCode).toBe(500);
    expect(response.json<{ error: string }>()).toEqual({ error: TASK_SAVE_FAILED_MESSAGE });
    expect(response.body).not.toContain('internal-host');
    expect(response.body).not.toContain('stack');
  });
});

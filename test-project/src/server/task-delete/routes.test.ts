import { afterEach, describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import { createInMemoryTaskRepository } from '../../db/in-memory-task-repository.js';
import type { CreateTaskInput, Task } from '../../models/task.js';
import type { TaskRepository } from '../../models/task-repository.js';
import {
  registerTaskDeleteRoutes,
  TASK_DELETE_FAILED_MESSAGE,
  TASK_NOT_FOUND_MESSAGE,
} from './routes.js';

const FIRST_ID = '3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e';
const SECOND_ID = '7a1c2e3f-5b6d-4c8e-9a0b-1c2d3e4f5a6b';
const UNKNOWN_ID = 'c0ffee00-1234-4abc-8def-0123456789ab';

function seedTasks(): Task[] {
  return [
    { id: FIRST_ID, title: 'Buy groceries', done: false, createdAt: new Date('2024-05-01T09:00:00.000Z') },
    { id: SECOND_ID, title: 'Call the plumber', done: true, createdAt: new Date('2024-05-01T10:00:00.000Z') },
  ];
}

let app: FastifyInstance | null = null;

async function buildApp(repository: TaskRepository): Promise<FastifyInstance> {
  const instance = Fastify();
  await registerTaskDeleteRoutes(instance, { repository });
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

describe('DELETE /api/tasks/:id', () => {
  it('answers 204 and removes the task permanently', async () => {
    const repository = createInMemoryTaskRepository(seedTasks());
    const server = await buildApp(repository);

    const response = await server.inject({ method: 'DELETE', url: `/api/tasks/${FIRST_ID}` });

    expect(response.statusCode).toBe(204);
    expect(response.body).toBe('');
    const remaining = await repository.listAll();
    expect(remaining.map((task: Task) => task.id)).toEqual([SECOND_ID]);
    expect(remaining[0]?.title).toBe('Call the plumber');
  });

  it('answers 404 with the not-found body for an unknown id', async () => {
    const repository = createInMemoryTaskRepository(seedTasks());
    const server = await buildApp(repository);

    const response = await server.inject({ method: 'DELETE', url: `/api/tasks/${UNKNOWN_ID}` });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: TASK_NOT_FOUND_MESSAGE });
    expect(await repository.listAll()).toHaveLength(2);
  });

  it('answers 404 when the task was already deleted', async () => {
    const repository = createInMemoryTaskRepository(seedTasks());
    const server = await buildApp(repository);

    const first = await server.inject({ method: 'DELETE', url: `/api/tasks/${SECOND_ID}` });
    const second = await server.inject({ method: 'DELETE', url: `/api/tasks/${SECOND_ID}` });

    expect(first.statusCode).toBe(204);
    expect(second.statusCode).toBe(404);
    expect(second.json()).toEqual({ error: 'Task not found' });
  });

  it('answers 404 for an id that is not a UUID', async () => {
    const repository = createInMemoryTaskRepository(seedTasks());
    const server = await buildApp(repository);

    const response = await server.inject({ method: 'DELETE', url: '/api/tasks/not-a-task' });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: TASK_NOT_FOUND_MESSAGE });
    expect(await repository.listAll()).toHaveLength(2);
  });

  it('accepts a JSON content type with an empty body', async () => {
    const repository = createInMemoryTaskRepository(seedTasks());
    const server = await buildApp(repository);

    const response = await server.inject({
      method: 'DELETE',
      url: `/api/tasks/${FIRST_ID}`,
      headers: { 'content-type': 'application/json' },
      payload: '',
    });

    expect(response.statusCode).toBe(204);
    expect(await repository.listAll()).toHaveLength(1);
  });

  it('accepts an empty JSON object as the body', async () => {
    const repository = createInMemoryTaskRepository(seedTasks());
    const server = await buildApp(repository);

    const response = await server.inject({
      method: 'DELETE',
      url: `/api/tasks/${FIRST_ID}`,
      headers: { 'content-type': 'application/json' },
      payload: '{}',
    });

    expect(response.statusCode).toBe(204);
  });

  it('answers 500 with a generic body when the store fails', async () => {
    const failing: TaskRepository = {
      async listAll(): Promise<Task[]> {
        return [];
      },
      async create(input: CreateTaskInput): Promise<Task> {
        return { id: FIRST_ID, title: input.title, done: false, createdAt: new Date('2024-05-01T09:00:00.000Z') };
      },
      async updateTitle(_id: string, _title: string): Promise<Task | null> {
        return null;
      },
      async setDone(_id: string, _done: boolean): Promise<Task | null> {
        return null;
      },
      async delete(_id: string): Promise<boolean> {
        throw new Error('connection refused at secret-host');
      },
    };
    const server = await buildApp(failing);

    const response = await server.inject({ method: 'DELETE', url: `/api/tasks/${FIRST_ID}` });

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ error: TASK_DELETE_FAILED_MESSAGE });
    expect(response.body).not.toContain('secret-host');
  });

  it('does not answer other methods on the task address', async () => {
    const repository = createInMemoryTaskRepository(seedTasks());
    const server = await buildApp(repository);

    const response = await server.inject({ method: 'GET', url: `/api/tasks/${FIRST_ID}` });

    expect(response.statusCode).toBe(404);
    expect(await repository.listAll()).toHaveLength(2);
  });
});

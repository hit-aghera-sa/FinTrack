import { describe, it, expect, afterEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import { createInMemoryTaskRepository } from '../../db/in-memory-task-repository.js';
import type { Task, TaskDto } from '../../models/task.js';
import type { TaskRepository } from '../../models/task-repository.js';
import { registerTaskCompleteRoutes } from './routes.js';
import {
  DONE_BODY_NOT_OBJECT_MESSAGE,
  DONE_REQUIRED_MESSAGE,
  TASK_DONE_FAILED_MESSAGE,
  TASK_NOT_FOUND_MESSAGE,
  taskDonePath,
  unknownFieldMessage,
} from './contract.js';

interface ErrorBody {
  error: string;
}

const firstTask: Task = {
  id: randomUUID(),
  title: 'Buy oat milk',
  done: false,
  createdAt: new Date('2024-05-01T09:00:00.000Z'),
};

const secondTask: Task = {
  id: randomUUID(),
  title: 'Call the plumber',
  done: true,
  createdAt: new Date('2024-05-01T10:00:00.000Z'),
};

let app: FastifyInstance | null = null;

async function buildApp(repository: TaskRepository): Promise<FastifyInstance> {
  const instance = Fastify();
  await registerTaskCompleteRoutes(instance, { repository });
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

describe('PUT /api/tasks/:id/done', () => {
  it('marks a task as done and keeps its title', async () => {
    const repository = createInMemoryTaskRepository([firstTask, secondTask]);
    const server = await buildApp(repository);

    const response = await server.inject({
      method: 'PUT',
      url: taskDonePath(firstTask.id),
      payload: { done: true },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<TaskDto>();
    expect(body).toEqual({
      id: firstTask.id,
      title: 'Buy oat milk',
      done: true,
      createdAt: '2024-05-01T09:00:00.000Z',
      updatedAt: expect.any(String),
    });
  });

  it('keeps a done task in the list, in its place', async () => {
    const repository = createInMemoryTaskRepository([firstTask, secondTask]);
    const server = await buildApp(repository);

    await server.inject({ method: 'PUT', url: taskDonePath(firstTask.id), payload: { done: true } });

    const tasks = await repository.listAll();
    expect(tasks.map((task: Task) => task.id)).toEqual([firstTask.id, secondTask.id]);
    expect(tasks[0]?.done).toBe(true);
    expect(tasks[0]?.title).toBe('Buy oat milk');
  });

  it('unticks a done task', async () => {
    const repository = createInMemoryTaskRepository([firstTask, secondTask]);
    const server = await buildApp(repository);

    const response = await server.inject({
      method: 'PUT',
      url: taskDonePath(secondTask.id),
      payload: { done: false },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json<TaskDto>().done).toBe(false);
    const tasks = await repository.listAll();
    expect(tasks[1]?.done).toBe(false);
  });

  it('answers 400 when done is missing', async () => {
    const server = await buildApp(createInMemoryTaskRepository([firstTask]));
    const response = await server.inject({ method: 'PUT', url: taskDonePath(firstTask.id), payload: {} });
    expect(response.statusCode).toBe(400);
    expect(response.json<ErrorBody>()).toEqual({ error: DONE_REQUIRED_MESSAGE });
  });

  it('answers 400 when done is not a boolean, without changing the task', async () => {
    const repository = createInMemoryTaskRepository([firstTask]);
    const server = await buildApp(repository);

    const asText = await server.inject({
      method: 'PUT',
      url: taskDonePath(firstTask.id),
      payload: { done: 'true' },
    });
    expect(asText.statusCode).toBe(400);
    expect(asText.json<ErrorBody>()).toEqual({ error: DONE_REQUIRED_MESSAGE });

    const asNumber = await server.inject({
      method: 'PUT',
      url: taskDonePath(firstTask.id),
      payload: { done: 1 },
    });
    expect(asNumber.statusCode).toBe(400);

    const tasks = await repository.listAll();
    expect(tasks[0]?.done).toBe(false);
  });

  it('answers 400 for unknown fields', async () => {
    const server = await buildApp(createInMemoryTaskRepository([firstTask]));
    const response = await server.inject({
      method: 'PUT',
      url: taskDonePath(firstTask.id),
      payload: { done: true, title: 'Something else' },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json<ErrorBody>()).toEqual({ error: unknownFieldMessage('title') });
  });

  it('answers 400 when the body is not an object', async () => {
    const server = await buildApp(createInMemoryTaskRepository([firstTask]));
    const response = await server.inject({
      method: 'PUT',
      url: taskDonePath(firstTask.id),
      headers: { 'content-type': 'application/json' },
      payload: '[true]',
    });
    expect(response.statusCode).toBe(400);
    expect(response.json<ErrorBody>()).toEqual({ error: DONE_BODY_NOT_OBJECT_MESSAGE });
  });

  it('answers 404 for an unknown id', async () => {
    const server = await buildApp(createInMemoryTaskRepository([firstTask]));
    const response = await server.inject({
      method: 'PUT',
      url: taskDonePath(randomUUID()),
      payload: { done: true },
    });
    expect(response.statusCode).toBe(404);
    expect(response.json<ErrorBody>()).toEqual({ error: TASK_NOT_FOUND_MESSAGE });
  });

  it('answers 404 for a malformed id', async () => {
    const server = await buildApp(createInMemoryTaskRepository([firstTask]));
    const response = await server.inject({
      method: 'PUT',
      url: taskDonePath('not-a-task-id'),
      payload: { done: true },
    });
    expect(response.statusCode).toBe(404);
    expect(response.json<ErrorBody>()).toEqual({ error: TASK_NOT_FOUND_MESSAGE });
  });

  it('answers a generic 500 when the store fails, without leaking the cause', async () => {
    const base = createInMemoryTaskRepository([firstTask]);
    const failing: TaskRepository = {
      listAll: () => base.listAll(),
      create: (input) => base.create(input),
      updateTitle: (id: string, title: string) => base.updateTitle(id, title),
      setDone: async (_id: string, _done: boolean): Promise<Task | null> => {
        throw new Error('connection refused at db-host');
      },
      delete: (id: string) => base.delete(id),
    };
    const server = await buildApp(failing);

    const response = await server.inject({
      method: 'PUT',
      url: taskDonePath(firstTask.id),
      payload: { done: true },
    });

    expect(response.statusCode).toBe(500);
    expect(response.json<ErrorBody>()).toEqual({ error: TASK_DONE_FAILED_MESSAGE });
    expect(response.body).not.toContain('db-host');
  });
});

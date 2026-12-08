import { describe, it, expect, afterEach } from 'vitest';
import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';

import { createInMemoryTaskRepository } from '../../db/in-memory-task-repository.js';
import type { CreateTaskInput, Task, TaskDto } from '../../models/task.js';
import type { TaskRepository } from '../../models/task-repository.js';
import {
  LIST_TASKS_FAILED_MESSAGE,
  TASKS_LIST_PATH,
  compareByCreation,
  registerTaskListRoutes,
} from './routes.js';

const apps: FastifyInstance[] = [];

async function buildApp(repository: TaskRepository): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  await registerTaskListRoutes(app, { repository });
  await app.ready();
  apps.push(app);
  return app;
}

function task(id: string, title: string, done: boolean, iso: string): Task {
  return { id, title, done, createdAt: new Date(iso) };
}

const FIRST_ID = '11111111-1111-4111-8111-111111111111';
const SECOND_ID = '22222222-2222-4222-8222-222222222222';
const THIRD_ID = '33333333-3333-4333-8333-333333333333';

afterEach(async () => {
  while (apps.length > 0) {
    const app = apps.pop();
    if (app !== undefined) {
      await app.close();
    }
  }
});

describe('GET /api/tasks', () => {
  it('answers an empty array when there are no tasks', async () => {
    const app = await buildApp(createInMemoryTaskRepository());
    const response = await app.inject({ method: 'GET', url: TASKS_LIST_PATH });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([]);
  });

  it('lists tasks oldest first', async () => {
    const repository = createInMemoryTaskRepository([
      task(THIRD_ID, 'Water the plants', false, '2026-03-03T09:00:00.000Z'),
      task(FIRST_ID, 'Buy milk', false, '2026-03-01T09:00:00.000Z'),
      task(SECOND_ID, 'Call the bank', false, '2026-03-02T09:00:00.000Z'),
    ]);
    const app = await buildApp(repository);
    const response = await app.inject({ method: 'GET', url: TASKS_LIST_PATH });
    expect(response.statusCode).toBe(200);
    const body = response.json() as TaskDto[];
    expect(body.map((item: TaskDto) => item.title)).toEqual(['Buy milk', 'Call the bank', 'Water the plants']);
  });

  it('includes done tasks in their place', async () => {
    const repository = createInMemoryTaskRepository([
      task(FIRST_ID, 'Buy milk', true, '2026-03-01T09:00:00.000Z'),
      task(SECOND_ID, 'Call the bank', false, '2026-03-02T09:00:00.000Z'),
    ]);
    const app = await buildApp(repository);
    const response = await app.inject({ method: 'GET', url: TASKS_LIST_PATH });
    const body = response.json() as TaskDto[];
    expect(body).toHaveLength(2);
    expect(body[0]).toEqual({
      id: FIRST_ID,
      title: 'Buy milk',
      done: true,
      createdAt: '2026-03-01T09:00:00.000Z',
      updatedAt: '2026-03-01T09:00:00.000Z',
    });
    expect(body[1]?.done).toBe(false);
  });

  it('shows tasks saved earlier on a later request', async () => {
    const repository = createInMemoryTaskRepository();
    await repository.create({ title: 'Plan the trip' });
    await repository.create({ title: 'Pack the bags' });
    const app = await buildApp(repository);
    const first = await app.inject({ method: 'GET', url: TASKS_LIST_PATH });
    const second = await app.inject({ method: 'GET', url: TASKS_LIST_PATH });
    const titles = (second.json() as TaskDto[]).map((item: TaskDto) => item.title);
    expect(titles).toEqual(['Plan the trip', 'Pack the bags']);
    expect(second.json()).toEqual(first.json());
  });

  it('answers 500 with a generic error when the repository fails', async () => {
    const failing: TaskRepository = {
      async listAll(): Promise<Task[]> {
        throw new Error('connection refused at secret-host');
      },
      async create(_input: CreateTaskInput): Promise<Task> {
        throw new Error('not used');
      },
      async updateTitle(_id: string, _title: string): Promise<Task | null> {
        throw new Error('not used');
      },
      async setDone(_id: string, _done: boolean): Promise<Task | null> {
        throw new Error('not used');
      },
      async delete(_id: string): Promise<boolean> {
        throw new Error('not used');
      },
    };
    const app = await buildApp(failing);
    const response = await app.inject({ method: 'GET', url: TASKS_LIST_PATH });
    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ error: LIST_TASKS_FAILED_MESSAGE });
    expect(response.body).not.toContain('secret-host');
  });
});

describe('compareByCreation', () => {
  it('orders by createdAt, then by id', () => {
    const sameTime = '2026-03-01T09:00:00.000Z';
    const a = task(SECOND_ID, 'Second', false, sameTime);
    const b = task(FIRST_ID, 'First', false, sameTime);
    const c = task(THIRD_ID, 'Earliest', false, '2026-02-01T09:00:00.000Z');
    const sorted = [a, b, c].sort(compareByCreation).map((item: Task) => item.title);
    expect(sorted).toEqual(['Earliest', 'First', 'Second']);
  });
});

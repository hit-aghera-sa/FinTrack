import { afterEach, describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';

import type { Todo } from '../../models/todo.js';
import { TODOS_PATH, compareOldestFirst, orderTodos, registerTodoListRoutesWith } from './list-todos.js';

function todo(id: string, title: string, createdAt: string, done: boolean = false): Todo {
  return { id, title, done, createdAt, updatedAt: createdAt };
}

const first = todo('a1', 'Buy milk', '2026-03-01T09:00:00.000Z');
const second = todo('b2', 'Water plants', '2026-03-02T09:00:00.000Z', true);
const third = todo('c3', 'Call the bank', '2026-03-03T09:00:00.000Z');

let app: FastifyInstance | null = null;

async function serverWith(list: () => Promise<Todo[]>): Promise<FastifyInstance> {
  const server = Fastify({ logger: false });
  await registerTodoListRoutesWith(server, { repository: { list } });
  await server.ready();
  app = server;
  return server;
}

afterEach(async () => {
  if (app !== null) {
    await app.close();
    app = null;
  }
});

describe('orderTodos', () => {
  it('puts the oldest task first', () => {
    expect(orderTodos([third, first, second]).map((t: Todo) => t.id)).toEqual(['a1', 'b2', 'c3']);
  });

  it('breaks a tie in createdAt by id', () => {
    const x = todo('x9', 'Tie one', '2026-03-05T09:00:00.000Z');
    const y = todo('m5', 'Tie two', '2026-03-05T09:00:00.000Z');
    expect(compareOldestFirst(x, y)).toBe(1);
    expect(orderTodos([x, y]).map((t: Todo) => t.id)).toEqual(['m5', 'x9']);
  });

  it('leaves the input untouched', () => {
    const input = [third, first];
    orderTodos(input);
    expect(input.map((t: Todo) => t.id)).toEqual(['c3', 'a1']);
  });
});

describe('GET /api/todos', () => {
  it('answers 200 with every stored task, oldest first', async () => {
    const server = await serverWith(async () => [third, first, second]);
    const response = await server.inject({ method: 'GET', url: TODOS_PATH });
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const body = response.json() as Todo[];
    expect(body).toEqual([first, second, third]);
  });

  it('answers 200 with an empty array when nothing is stored', async () => {
    const server = await serverWith(async () => []);
    const response = await server.inject({ method: 'GET', url: TODOS_PATH });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([]);
  });

  it('answers 500 with an internal_error body when the repository fails', async () => {
    const server = await serverWith(async () => {
      throw new Error('connection refused at db-host');
    });
    const response = await server.inject({ method: 'GET', url: TODOS_PATH });
    expect(response.statusCode).toBe(500);
    const body = response.json() as { error: string; message: string };
    expect(body.error).toBe('internal_error');
    expect(body.message).toBe('The tasks could not be loaded. Try again shortly.');
    expect(response.body).not.toContain('connection refused');
    expect(response.body).not.toContain('stack');
  });
});

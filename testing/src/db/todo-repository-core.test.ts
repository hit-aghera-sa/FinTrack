import { describe, it, expect, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import {
  createTodoRepository,
  InvalidTodoTitleError,
  isRecordNotFound,
  toTodo,
} from './todo-repository-core.js';
import type { TodoRow } from './todo-repository-core.js';

const created = new Date('2026-12-01T10:00:00.000Z');
const updated = new Date('2026-12-02T11:30:00.000Z');

function row(overrides: Partial<TodoRow> = {}): TodoRow {
  return {
    id: 'todo-alpha',
    title: 'Water the plants',
    done: false,
    createdAt: created,
    updatedAt: updated,
    ...overrides,
  };
}

function notFound(): Error & { code: string } {
  return Object.assign(new Error('Record to update not found.'), { code: 'P2025' });
}

function fakeDb() {
  const todo = {
    findMany: vi.fn(async (_args: unknown): Promise<TodoRow[]> => [row()]),
    create: vi.fn(async (args: { data: { title: string } }): Promise<TodoRow> => row({ title: args.data.title })),
    update: vi.fn(async (_args: unknown): Promise<TodoRow> => row()),
    delete: vi.fn(async (_args: unknown): Promise<TodoRow> => row()),
  };
  const db = { todo } as unknown as PrismaClient;
  return { db, todo };
}

describe('toTodo', () => {
  it('maps a row to the Todo record with ISO timestamps', () => {
    expect(toTodo(row())).toEqual({
      id: 'todo-alpha',
      title: 'Water the plants',
      done: false,
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-02T11:30:00.000Z',
    });
  });
});

describe('isRecordNotFound', () => {
  it('recognises Prisma P2025 only', () => {
    expect(isRecordNotFound(notFound())).toBe(true);
    expect(isRecordNotFound(new Error('boom'))).toBe(false);
    expect(isRecordNotFound(null)).toBe(false);
    expect(isRecordNotFound('P2025')).toBe(false);
  });
});

describe('createTodoRepository', () => {
  it('lists oldest first, by createdAt then id', async () => {
    const { db, todo } = fakeDb();
    const result = await createTodoRepository(db).list();
    expect(todo.findMany).toHaveBeenCalledWith({ orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
    expect(result).toEqual([toTodo(row())]);
  });

  it('creates a todo with a trimmed title', async () => {
    const { db, todo } = fakeDb();
    const result = await createTodoRepository(db).create({ title: '  Call the bank  ' });
    expect(todo.create).toHaveBeenCalledWith({ data: { title: 'Call the bank' } });
    expect(result.title).toBe('Call the bank');
  });

  it('refuses a blank title on create without touching the database', async () => {
    const { db, todo } = fakeDb();
    await expect(createTodoRepository(db).create({ title: '   ' })).rejects.toBeInstanceOf(InvalidTodoTitleError);
    expect(todo.create).not.toHaveBeenCalled();
  });

  it('renames a todo', async () => {
    const { db, todo } = fakeDb();
    todo.update.mockResolvedValueOnce(row({ title: 'Water the balcony plants' }));
    const result = await createTodoRepository(db).rename('todo-alpha', ' Water the balcony plants ');
    expect(todo.update).toHaveBeenCalledWith({ where: { id: 'todo-alpha' }, data: { title: 'Water the balcony plants' } });
    expect(result?.title).toBe('Water the balcony plants');
  });

  it('refuses a blank title on rename', async () => {
    const { db, todo } = fakeDb();
    await expect(createTodoRepository(db).rename('todo-alpha', '')).rejects.toBeInstanceOf(InvalidTodoTitleError);
    expect(todo.update).not.toHaveBeenCalled();
  });

  it('returns null when renaming an unknown todo', async () => {
    const { db, todo } = fakeDb();
    todo.update.mockRejectedValueOnce(notFound());
    await expect(createTodoRepository(db).rename('missing', 'New words')).resolves.toBeNull();
  });

  it('sets done and returns the updated todo', async () => {
    const { db, todo } = fakeDb();
    todo.update.mockResolvedValueOnce(row({ done: true }));
    const result = await createTodoRepository(db).setDone('todo-alpha', true);
    expect(todo.update).toHaveBeenCalledWith({ where: { id: 'todo-alpha' }, data: { done: true } });
    expect(result?.done).toBe(true);
  });

  it('returns null when toggling an unknown todo', async () => {
    const { db, todo } = fakeDb();
    todo.update.mockRejectedValueOnce(notFound());
    await expect(createTodoRepository(db).setDone('missing', false)).resolves.toBeNull();
  });

  it('rethrows errors other than not found', async () => {
    const { db, todo } = fakeDb();
    todo.update.mockRejectedValueOnce(new Error('connection lost'));
    await expect(createTodoRepository(db).setDone('todo-alpha', true)).rejects.toThrow('connection lost');
  });

  it('removes a todo and reports true', async () => {
    const { db, todo } = fakeDb();
    await expect(createTodoRepository(db).remove('todo-alpha')).resolves.toBe(true);
    expect(todo.delete).toHaveBeenCalledWith({ where: { id: 'todo-alpha' } });
  });

  it('reports false when removing an unknown todo', async () => {
    const { db, todo } = fakeDb();
    todo.delete.mockRejectedValueOnce(notFound());
    await expect(createTodoRepository(db).remove('missing')).resolves.toBe(false);
  });
});

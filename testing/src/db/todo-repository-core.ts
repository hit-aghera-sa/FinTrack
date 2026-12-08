// src/db/todo-repository-core.ts
//
// The todo repository logic. It takes the Prisma client as a parameter and imports no runtime value from
// @prisma/client, so it can be unit-tested without a database.

import type { PrismaClient } from '@prisma/client';
import type { CreateTodoInput, Todo } from '../models/todo.js';
import { validateTodoTitle } from '../models/todo-validation.js';

export interface TodoRepository {
  list(): Promise<Todo[]>;
  create(input: CreateTodoInput): Promise<Todo>;
  rename(id: string, title: string): Promise<Todo | null>;
  setDone(id: string, done: boolean): Promise<Todo | null>;
  remove(id: string): Promise<boolean>;
}

/** A todo row as the database returns it. */
export interface TodoRow {
  id: string;
  title: string;
  done: boolean;
  createdAt: Date;
  updatedAt: Date;
}

/** Thrown when a title breaks the shared title rule; the API checks first, so this is a last line of defence. */
export class InvalidTodoTitleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidTodoTitleError';
  }
}

/** Map a database row to the Todo record the API sends. */
export function toTodo(row: TodoRow): Todo {
  return {
    id: row.id,
    title: row.title,
    done: row.done,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** True for Prisma's "record to update/delete does not exist" error (P2025). */
export function isRecordNotFound(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2025';
}

function requireValidTitle(raw: unknown): string {
  const result = validateTodoTitle(raw);
  if (!result.ok) {
    throw new InvalidTodoTitleError(result.message);
  }
  return result.title;
}

export function createTodoRepository(db: PrismaClient): TodoRepository {
  return {
    async list(): Promise<Todo[]> {
      const rows = await db.todo.findMany({
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      return rows.map((row: TodoRow) => toTodo(row));
    },

    async create(input: CreateTodoInput): Promise<Todo> {
      const title = requireValidTitle(input.title);
      const row = await db.todo.create({ data: { title } });
      return toTodo(row);
    },

    async rename(id: string, title: string): Promise<Todo | null> {
      const clean = requireValidTitle(title);
      try {
        const row = await db.todo.update({ where: { id }, data: { title: clean } });
        return toTodo(row);
      } catch (error: unknown) {
        if (isRecordNotFound(error)) return null;
        throw error;
      }
    },

    async setDone(id: string, done: boolean): Promise<Todo | null> {
      try {
        const row = await db.todo.update({ where: { id }, data: { done } });
        return toTodo(row);
      } catch (error: unknown) {
        if (isRecordNotFound(error)) return null;
        throw error;
      }
    },

    async remove(id: string): Promise<boolean> {
      try {
        await db.todo.delete({ where: { id } });
        return true;
      } catch (error: unknown) {
        if (isRecordNotFound(error)) return false;
        throw error;
      }
    },
  };
}

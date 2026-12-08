// src/db/task-repository.ts
//
// The Prisma-backed TaskRepository. Every method awaits its database write before resolving, so the UI never shows
// an unsaved change as saved. No connection is made on import: the client is created lazily on first use.

import type { PrismaClient } from '@prisma/client';
import type { CreateTaskInput, Task } from '../models/task.js';
import type { TaskRepository } from '../models/task-repository.js';
import { getPrismaClient } from './client.js';

interface TaskRow {
  id: string;
  title: string;
  done: boolean;
  createdAt: Date;
  updatedAt: Date;
}

function toTask(row: TaskRow): Task {
  return { id: row.id, title: row.title, done: row.done, createdAt: row.createdAt, updatedAt: row.updatedAt };
}

/** Prisma's "record to update/delete does not exist" error. */
function isRecordNotFound(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2025';
}

export function createPrismaTaskRepository(getClient: () => PrismaClient): TaskRepository {
  return {
    async listAll(): Promise<Task[]> {
      const rows = await getClient().task.findMany({
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      return rows.map((row: TaskRow) => toTask(row));
    },

    async create(input: CreateTaskInput): Promise<Task> {
      const row = await getClient().task.create({
        data: { title: input.title, done: false },
      });
      return toTask(row);
    },

    async updateTitle(id: string, title: string): Promise<Task | null> {
      try {
        const row = await getClient().task.update({ where: { id }, data: { title } });
        return toTask(row);
      } catch (error: unknown) {
        if (isRecordNotFound(error)) {
          return null;
        }
        throw error;
      }
    },

    async setDone(id: string, done: boolean): Promise<Task | null> {
      try {
        const row = await getClient().task.update({ where: { id }, data: { done } });
        return toTask(row);
      } catch (error: unknown) {
        if (isRecordNotFound(error)) {
          return null;
        }
        throw error;
      }
    },

    async delete(id: string): Promise<boolean> {
      try {
        await getClient().task.delete({ where: { id } });
        return true;
      } catch (error: unknown) {
        if (isRecordNotFound(error)) {
          return false;
        }
        throw error;
      }
    },
  };
}

/** The app's task repository, backed by PostgreSQL through Prisma. */
export const taskRepository: TaskRepository = createPrismaTaskRepository(getPrismaClient);

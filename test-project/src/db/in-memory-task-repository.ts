// src/db/in-memory-task-repository.ts
//
// A TaskRepository kept in memory, with the same semantics as the Prisma-backed one, for unit tests in other lanes.

import { randomUUID } from 'node:crypto';
import type { CreateTaskInput, Task } from '../models/task.js';
import type { TaskRepository } from '../models/task-repository.js';

function cloneTask(task: Task): Task {
  return {
    id: task.id,
    title: task.title,
    done: task.done,
    createdAt: new Date(task.createdAt.getTime()),
    updatedAt: new Date((task.updatedAt ?? task.createdAt).getTime()),
  };
}

function compareTasks(a: Task, b: Task): number {
  const byTime = a.createdAt.getTime() - b.createdAt.getTime();
  if (byTime !== 0) {
    return byTime;
  }
  if (a.id < b.id) {
    return -1;
  }
  if (a.id > b.id) {
    return 1;
  }
  return 0;
}

export function createInMemoryTaskRepository(seed?: Task[]): TaskRepository {
  const tasks = new Map<string, Task>();
  let lastCreatedAt = 0;
  for (const task of seed ?? []) {
    tasks.set(task.id, cloneTask(task));
    lastCreatedAt = Math.max(lastCreatedAt, task.createdAt.getTime());
  }

  /** Creation time that is always later than every earlier task, so creation order is kept. */
  function nextCreatedAt(): Date {
    const now = Date.now();
    const time = now > lastCreatedAt ? now : lastCreatedAt + 1;
    lastCreatedAt = time;
    return new Date(time);
  }

  return {
    async listAll(): Promise<Task[]> {
      return [...tasks.values()].sort(compareTasks).map((task: Task) => cloneTask(task));
    },

    async create(input: CreateTaskInput): Promise<Task> {
      const task: Task = {
        id: randomUUID(),
        title: input.title,
        done: false,
        createdAt: nextCreatedAt(),
      };
      tasks.set(task.id, task);
      return cloneTask(task);
    },

    async updateTitle(id: string, title: string): Promise<Task | null> {
      const existing = tasks.get(id);
      if (existing === undefined) {
        return null;
      }
      const updated: Task = { ...existing, title, updatedAt: new Date() };
      tasks.set(id, updated);
      return cloneTask(updated);
    },

    async setDone(id: string, done: boolean): Promise<Task | null> {
      const existing = tasks.get(id);
      if (existing === undefined) {
        return null;
      }
      const updated: Task = { ...existing, done, updatedAt: new Date() };
      tasks.set(id, updated);
      return cloneTask(updated);
    },

    async delete(id: string): Promise<boolean> {
      return tasks.delete(id);
    },
  };
}

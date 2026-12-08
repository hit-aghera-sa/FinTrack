// src/models/task-repository.ts
//
// The storage interface for tasks. The Prisma-backed implementation is src/db/task-repository.ts (taskRepository);
// an in-memory one with the same semantics is src/db/in-memory-task-repository.ts (createInMemoryTaskRepository).

import type { CreateTaskInput, Task } from './task.js';

export interface TaskRepository {
  /** Every task, done or not, oldest first (createdAt, then id). */
  listAll(): Promise<Task[]>;
  /** Stores a new task with done = false and resolves once it is saved. */
  create(input: CreateTaskInput): Promise<Task>;
  /** Replaces the title, keeping done and position. Null when no task has this id. */
  updateTitle(id: string, title: string): Promise<Task | null>;
  /** Sets done, keeping title and position. Null when no task has this id. */
  setDone(id: string, done: boolean): Promise<Task | null>;
  /** Removes the task permanently. False when no task has this id. */
  delete(id: string): Promise<boolean>;
}

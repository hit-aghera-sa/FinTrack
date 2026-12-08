// src/db/todo-repository.ts
//
// The app's todo repository, wired to the shared Prisma client. Every change is written to the database
// before the returned promise resolves.

import { prisma } from './client.js';
import { createTodoRepository } from './todo-repository-core.js';
import type { TodoRepository } from './todo-repository-core.js';

export {
  createTodoRepository,
  toTodo,
  isRecordNotFound,
  InvalidTodoTitleError,
} from './todo-repository-core.js';
export type { TodoRepository, TodoRow } from './todo-repository-core.js';

export const todoRepository: TodoRepository = createTodoRepository(prisma);

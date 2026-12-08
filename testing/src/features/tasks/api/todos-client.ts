// src/features/tasks/api/todos-client.ts
//
// The My Tasks screen's client for the todo API. Every call goes to this app's own /api routes through the shared
// apiRequest, so a failure always arrives as an ApiError (status, code, readable message).
import { ApiError, apiRequest, UNEXPECTED_RESPONSE_CODE, UNEXPECTED_RESPONSE_MESSAGE } from '../../../core/http.js';
import type { CreateTodoInput, RenameTodoInput, SetTodoDoneInput, Todo } from '../../../models/todo.js';

/** The collection address: GET lists every todo, POST creates one. */
export const TODOS_API_PATH = '/api/todos';

/** One todo's address: PATCH renames it, DELETE removes it. */
export function todoApiPath(id: string): string {
  return `${TODOS_API_PATH}/${encodeURIComponent(id)}`;
}

/** One todo's done flag: PATCH sets it. */
export function todoDoneApiPath(id: string): string {
  return `${todoApiPath(id)}/done`;
}

export interface TodosClient {
  list(): Promise<Todo[]>;
  create(input: CreateTodoInput): Promise<Todo>;
  rename(id: string, input: RenameTodoInput): Promise<Todo>;
  setDone(id: string, input: SetTodoDoneInput): Promise<Todo>;
  remove(id: string): Promise<void>;
}

/** Whether a value is a todo as the API sends it. */
export function isTodo(value: unknown): value is Todo {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.title === 'string' &&
    typeof candidate.done === 'boolean' &&
    typeof candidate.createdAt === 'string' &&
    typeof candidate.updatedAt === 'string'
  );
}

function unexpected(): ApiError {
  return new ApiError(200, UNEXPECTED_RESPONSE_CODE, UNEXPECTED_RESPONSE_MESSAGE);
}

function expectTodo(value: unknown): Todo {
  if (!isTodo(value)) throw unexpected();
  return value;
}

/** The app's todo client. */
export const todosClient: TodosClient = {
  async list(): Promise<Todo[]> {
    const rows = await apiRequest<unknown>(TODOS_API_PATH);
    if (!Array.isArray(rows)) throw unexpected();
    return rows.filter((row: unknown): row is Todo => isTodo(row));
  },
  async create(input: CreateTodoInput): Promise<Todo> {
    const saved = await apiRequest<unknown>(TODOS_API_PATH, { method: 'POST', body: { title: input.title } });
    return expectTodo(saved);
  },
  async rename(id: string, input: RenameTodoInput): Promise<Todo> {
    const saved = await apiRequest<unknown>(todoApiPath(id), { method: 'PATCH', body: { title: input.title } });
    return expectTodo(saved);
  },
  async setDone(id: string, input: SetTodoDoneInput): Promise<Todo> {
    const saved = await apiRequest<unknown>(todoDoneApiPath(id), { method: 'PATCH', body: { done: input.done } });
    return expectTodo(saved);
  },
  async remove(id: string): Promise<void> {
    await apiRequest<unknown>(todoApiPath(id), { method: 'DELETE' });
  },
};

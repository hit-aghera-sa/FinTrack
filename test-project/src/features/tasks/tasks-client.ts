// src/features/tasks/tasks-client.ts
//
// The typed client of the task API. Every call goes through the core apiRequest, so a failure is an ApiError carrying
// the HTTP status (404 when the task no longer exists) and a message safe to show.
import { ApiError, GENERIC_ERROR_MESSAGE, apiRequest } from '../../core/http.js';
import type { TaskDto } from '../../models/task.js';

/** The address of the task collection. */
export const TASKS_PATH = '/api/tasks';

export interface TasksClient {
  list(): Promise<TaskDto[]>;
  create(title: string): Promise<TaskDto>;
  updateTitle(id: string, title: string): Promise<TaskDto>;
  setDone(id: string, done: boolean): Promise<TaskDto>;
  remove(id: string): Promise<void>;
}

/** The address of one task. */
export function taskPath(id: string): string {
  return `${TASKS_PATH}/${encodeURIComponent(id)}`;
}

/** True when the value has the shape the API sends a task in. */
export function isTaskDto(value: unknown): value is TaskDto {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === 'string' &&
    typeof record.title === 'string' &&
    typeof record.done === 'boolean' &&
    typeof record.createdAt === 'string'
  );
}

/** True when the error says the task does not exist (any more). */
export function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}

function expectTask(value: unknown): TaskDto {
  if (!isTaskDto(value)) {
    throw new ApiError(502, GENERIC_ERROR_MESSAGE);
  }
  return { id: value.id, title: value.title, done: value.done, createdAt: value.createdAt };
}

/** The app's task client, talking to the same-origin /api. */
export const tasksClient: TasksClient = {
  async list(): Promise<TaskDto[]> {
    const body = await apiRequest<unknown>(TASKS_PATH);
    if (!Array.isArray(body)) {
      throw new ApiError(502, GENERIC_ERROR_MESSAGE);
    }
    return body.map((item: unknown) => expectTask(item));
  },

  async create(title: string): Promise<TaskDto> {
    return expectTask(await apiRequest<unknown>(TASKS_PATH, { method: 'POST', body: { title } }));
  },

  async updateTitle(id: string, title: string): Promise<TaskDto> {
    return expectTask(await apiRequest<unknown>(taskPath(id), { method: 'PATCH', body: { title } }));
  },

  async setDone(id: string, done: boolean): Promise<TaskDto> {
    return expectTask(await apiRequest<unknown>(`${taskPath(id)}/done`, { method: 'PUT', body: { done } }));
  },

  async remove(id: string): Promise<void> {
    await apiRequest<unknown>(taskPath(id), { method: 'DELETE' });
  },
};

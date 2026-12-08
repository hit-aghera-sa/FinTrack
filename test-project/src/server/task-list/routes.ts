// src/server/task-list/routes.ts
//
// The Task listing API: GET /api/tasks answers every task, done or not, oldest first, so the list survives a refresh
// or a later visit. src/server/app.ts (generated, fixed) calls registerTaskListRoutes(app) once; tests pass an
// in-memory repository through opts.repository.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import { taskRepository } from '../../db/task-repository.js';
import { toTaskDto } from '../../models/task.js';
import type { Task, TaskDto } from '../../models/task.js';
import type { TaskRepository } from '../../models/task-repository.js';

/** The address of the task list. */
export const TASKS_LIST_PATH = '/api/tasks';

/** The message a failed load answers with (the client shows its own wording). */
export const LIST_TASKS_FAILED_MESSAGE = "Couldn't load your tasks.";

/** Options for registerTaskListRoutes: the repository to read (the Prisma-backed one by default). */
export interface TaskListRoutesOptions {
  repository?: TaskRepository;
}

/** The body of a failed request. */
export interface TaskListErrorBody {
  error: string;
}

const taskDtoSchema = {
  type: 'object',
  required: ['id', 'title', 'done', 'createdAt'],
  properties: {
    id: { type: 'string' },
    title: { type: 'string' },
    done: { type: 'boolean' },
    createdAt: { type: 'string' },
    updatedAt: { type: 'string' },
  },
} as const;

const listTasksSchema = {
  response: {
    200: { type: 'array', items: taskDtoSchema },
    500: {
      type: 'object',
      required: ['error'],
      properties: { error: { type: 'string' } },
    },
  },
} as const;

/** Oldest first: by createdAt, then by id so tasks created in the same instant keep a stable order. */
export function compareByCreation(a: Task, b: Task): number {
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

/** Every task as the API sends it, oldest first. */
export async function listTaskDtos(repository: TaskRepository): Promise<TaskDto[]> {
  const tasks = await repository.listAll();
  return [...tasks].sort(compareByCreation).map((task: Task) => toTaskDto(task));
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Every /api route of task-list, registered on the server. */
export async function registerTaskListRoutes(
  app: FastifyInstance,
  opts?: { repository?: TaskRepository },
): Promise<void> {
  const repository: TaskRepository = opts?.repository ?? taskRepository;

  app.get(
    TASKS_LIST_PATH,
    { schema: listTasksSchema },
    async (request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> => {
      try {
        const tasks = await listTaskDtos(repository);
        return reply.code(200).send(tasks);
      } catch (error: unknown) {
        request.log.error({ err: error }, `Listing tasks failed: ${messageOf(error)}`);
        const body: TaskListErrorBody = { error: LIST_TASKS_FAILED_MESSAGE };
        return reply.code(500).send(body);
      }
    },
  );
}

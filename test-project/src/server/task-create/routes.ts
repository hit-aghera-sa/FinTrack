// src/server/task-create/routes.ts
//
// SEEDED by the engine. The SHAPE is fixed and the BODY is yours (the lane that owns src/server/task-create/).
//
// src/server/app.ts is generated and FIXED: it calls registerTaskCreateRoutes(app) once, after GET /api/health and before
// the built client. Register every /api route of this feature here (app.get, app.post, ...) and keep the code they
// call in this folder or in src/db. Never rename registerTaskCreateRoutes, never change its parameters, and never register
// these routes anywhere else: src/server/app.ts imports exactly this function from this file. A plugin the whole
// server needs (cookies, CORS) is registered here with fastify-plugin.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { parseTaskTitle, toTaskDto } from '../../models/task.js';
import type { Task } from '../../models/task.js';
import type { TaskRepository } from '../../models/task-repository.js';
import { taskRepository } from '../../db/task-repository.js';

/** The address of the create-task endpoint. */
export const TASK_CREATE_ROUTE = '/api/tasks';

/** Largest accepted request body, in bytes (Scope of Work 3.9). */
export const TASK_CREATE_BODY_LIMIT = 16 * 1024;

/** Generic answer when the task could not be stored; never carries internal details. */
export const TASK_SAVE_FAILED_MESSAGE = "Couldn't save the task. Please try again.";

/** Answer when the body is not a JSON object carrying a title. */
export const TASK_CREATE_INVALID_BODY_MESSAGE = 'Request body must be a JSON object with a title.';

export interface TaskCreateRouteOptions {
  repository?: TaskRepository;
}

const createTaskBodySchema = {
  type: 'object',
  required: ['title'],
  properties: {
    title: { type: 'string' },
  },
} as const;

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

const errorBodySchema = {
  type: 'object',
  required: ['error'],
  properties: {
    error: { type: 'string' },
  },
} as const;

/** Reads the raw title out of a request body of unknown shape. */
function readTitle(body: unknown): unknown {
  if (typeof body === 'object' && body !== null && 'title' in body) {
    return (body as { title?: unknown }).title;
  }
  return undefined;
}

/** Message for a field the create body does not accept: a new task carries its title and nothing else. */
export function unknownCreateFieldMessage(field: string): string {
  return `Unknown field: ${field}. A task holds only its title.`;
}

/** The first body field other than title, or undefined. */
function findUnknownField(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return undefined;
  }
  return Object.keys(body).find((key: string) => key !== 'title');
}

/** Every /api route of task-create, registered on the server. */
export async function registerTaskCreateRoutes(
  app: FastifyInstance,
  opts?: { repository?: TaskRepository },
): Promise<void> {
  const repository: TaskRepository = opts?.repository ?? taskRepository;

  app.post(
    TASK_CREATE_ROUTE,
    {
      bodyLimit: TASK_CREATE_BODY_LIMIT,
      attachValidation: true,
      schema: {
        body: createTaskBodySchema,
        response: {
          201: taskDtoSchema,
          400: errorBodySchema,
          500: errorBodySchema,
        },
      },
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parsed = parseTaskTitle(readTitle(request.body));

      if (request.validationError) {
        const message = parsed.ok ? TASK_CREATE_INVALID_BODY_MESSAGE : parsed.error;
        return reply.code(400).send({ error: message });
      }

      // A task holds its title only (the client chose "Title only"): any other field is refused, never dropped.
      const unknownField = findUnknownField(request.body);
      if (unknownField !== undefined) {
        return reply.code(400).send({ error: unknownCreateFieldMessage(unknownField) });
      }

      if (!parsed.ok) {
        return reply.code(400).send({ error: parsed.error });
      }

      let task: Task;
      try {
        task = await repository.create({ title: parsed.title });
      } catch (error: unknown) {
        request.log.error({ err: error }, 'Creating a task failed');
        return reply.code(500).send({ error: TASK_SAVE_FAILED_MESSAGE });
      }

      return reply.code(201).send(toTaskDto(task));
    },
  );
}

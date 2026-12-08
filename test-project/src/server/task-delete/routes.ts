// src/server/task-delete/routes.ts
//
// SEEDED by the engine. The SHAPE is fixed and the BODY is yours (the lane that owns src/server/task-delete/).
//
// src/server/app.ts is generated and FIXED: it calls registerTaskDeleteRoutes(app) once, after GET /api/health and before
// the built client. Register every /api route of this feature here (app.get, app.post, ...) and keep the code they
// call in this folder or in src/db. Never rename registerTaskDeleteRoutes, never change its parameters, and never register
// these routes anywhere else: src/server/app.ts imports exactly this function from this file. A plugin the whole
// server needs (cookies, CORS) is registered here with fastify-plugin.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { taskRepository } from '../../db/task-repository.js';
import { isTaskId } from '../../models/task.js';
import type { TaskRepository } from '../../models/task-repository.js';

/** The address of this feature's only route. */
export const TASK_DELETE_ROUTE = '/api/tasks/:id';

/** Body of the 404 answer when no task has the requested id. */
export const TASK_NOT_FOUND_MESSAGE = 'Task not found';

/** Body of the 500 answer when the database fails: generic, never a stack trace. */
export const TASK_DELETE_FAILED_MESSAGE = 'Something went wrong. Please try again.';

export interface TaskDeleteRouteOptions {
  /** The store to delete from; the Prisma-backed taskRepository when absent. */
  repository?: TaskRepository;
}

interface DeleteTaskParams {
  id: string;
}

const paramsSchema = {
  type: 'object',
  required: ['id'],
  additionalProperties: false,
  properties: {
    id: { type: 'string', minLength: 1, maxLength: 100 },
  },
} as const;

const errorBodySchema = {
  type: 'object',
  required: ['error'],
  properties: {
    error: { type: 'string' },
  },
} as const;

/** Parses a JSON body, accepting an empty one (a DELETE usually carries none). */
async function parseOptionalJson(_request: FastifyRequest, body: string | Buffer): Promise<unknown> {
  const text = typeof body === 'string' ? body : body.toString('utf8');
  if (text.trim() === '') {
    return undefined;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch (_error: unknown) {
    throw Object.assign(new Error('Request body is not valid JSON.'), { statusCode: 400 });
  }
}

/** Every /api route of task-delete, registered on the server. */
export async function registerTaskDeleteRoutes(
  app: FastifyInstance,
  opts?: { repository?: TaskRepository },
): Promise<void> {
  const repository: TaskRepository = opts?.repository ?? taskRepository;

  await app.register(async (scope: FastifyInstance): Promise<void> => {
    // Encapsulated: only this scope's routes accept an empty JSON body.
    scope.removeContentTypeParser('application/json');
    scope.addContentTypeParser('application/json', { parseAs: 'string' }, parseOptionalJson);

    scope.delete<{ Params: DeleteTaskParams }>(
      TASK_DELETE_ROUTE,
      {
        schema: {
          params: paramsSchema,
          response: {
            404: errorBodySchema,
            500: errorBodySchema,
          },
        },
      },
      async (
        request: FastifyRequest<{ Params: DeleteTaskParams }>,
        reply: FastifyReply,
      ): Promise<FastifyReply> => {
        const { id } = request.params;
        if (!isTaskId(id)) {
          return reply.code(404).send({ error: TASK_NOT_FOUND_MESSAGE });
        }

        let removed: boolean;
        try {
          removed = await repository.delete(id);
        } catch (error: unknown) {
          request.log.error({ err: error }, 'Deleting a task failed');
          return reply.code(500).send({ error: TASK_DELETE_FAILED_MESSAGE });
        }

        if (!removed) {
          return reply.code(404).send({ error: TASK_NOT_FOUND_MESSAGE });
        }
        return reply.code(204).send();
      },
    );
  });
}

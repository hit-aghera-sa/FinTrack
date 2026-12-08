// src/server/task-edit/routes.ts
//
// SEEDED by the engine. The SHAPE is fixed and the BODY is yours (the lane that owns src/server/task-edit/).
//
// src/server/app.ts is generated and FIXED: it calls registerTaskEditRoutes(app) once, after GET /api/health and before
// the built client. Register every /api route of this feature here (app.get, app.post, ...) and keep the code they
// call in this folder or in src/db. Never rename registerTaskEditRoutes, never change its parameters, and never register
// these routes anywhere else: src/server/app.ts imports exactly this function from this file. A plugin the whole
// server needs (cookies, CORS) is registered here with fastify-plugin.
import type { FastifyInstance } from 'fastify';
import { isTaskId, parseTaskTitle, toTaskDto } from '../../models/task.js';
import type { Task } from '../../models/task.js';
import type { TaskRepository } from '../../models/task-repository.js';
import { taskRepository } from '../../db/task-repository.js';

/** The address of one task. */
export const TASK_ITEM_ROUTE = '/api/tasks/:id';

/** 404 body message for an unknown or malformed id. */
export const TASK_NOT_FOUND_MESSAGE = 'Task not found';

/** 400 message when the body is not a JSON object. */
export const TASK_EDIT_BODY_MESSAGE = 'Send a JSON object with a title or a done value.';

/** 400 message when the body has neither title nor done. */
export const TASK_EDIT_EMPTY_MESSAGE = 'Provide a title or a done value to update.';

/** 400 message when done is not a boolean. */
export const TASK_EDIT_DONE_MESSAGE = 'Done must be true or false.';

/** 500 message: generic, never a stack trace. */
export const TASK_EDIT_INTERNAL_MESSAGE = 'Something went wrong. Please try again.';

const ALLOWED_FIELDS: ReadonlySet<string> = new Set<string>(['title', 'done']);

/** The validated changes a PATCH asks for. */
export interface TaskEditChanges {
  title?: string;
  done?: boolean;
}

export type TaskEditParseResult = { ok: true; changes: TaskEditChanges } | { ok: false; error: string };

export interface TaskEditRouteOptions {
  repository?: TaskRepository;
}

interface TaskEditParams {
  id: string;
}

/** Message for a field the PATCH body does not accept. */
export function unknownFieldMessage(field: string): string {
  return `Unknown field: ${field}.`;
}

/**
 * Checks a PATCH body: a JSON object with at least one of title (checked by parseTaskTitle) and done (a boolean), and
 * no other field.
 */
export function parseTaskEditBody(body: unknown): TaskEditParseResult {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, error: TASK_EDIT_BODY_MESSAGE };
  }
  const fields = new Map<string, unknown>(Object.entries(body));
  for (const key of fields.keys()) {
    if (!ALLOWED_FIELDS.has(key)) {
      return { ok: false, error: unknownFieldMessage(key) };
    }
  }
  if (!fields.has('title') && !fields.has('done')) {
    return { ok: false, error: TASK_EDIT_EMPTY_MESSAGE };
  }
  const changes: TaskEditChanges = {};
  if (fields.has('title')) {
    const parsed = parseTaskTitle(fields.get('title'));
    if (!parsed.ok) {
      return { ok: false, error: parsed.error };
    }
    changes.title = parsed.title;
  }
  if (fields.has('done')) {
    const done = fields.get('done');
    if (typeof done !== 'boolean') {
      return { ok: false, error: TASK_EDIT_DONE_MESSAGE };
    }
    changes.done = done;
  }
  return { ok: true, changes };
}

const routeSchema = {
  params: {
    type: 'object',
    required: ['id'],
    properties: { id: { type: 'string' } },
  },
  body: { type: 'object' },
} as const;

/** Every /api route of task-edit, registered on the server. */
export async function registerTaskEditRoutes(app: FastifyInstance, opts?: TaskEditRouteOptions): Promise<void> {
  const repository: TaskRepository = opts?.repository ?? taskRepository;

  // Another lane may already serve PATCH on this address; registering it twice would stop the server from booting.
  if (app.hasRoute({ method: 'PATCH', url: TASK_ITEM_ROUTE })) {
    return;
  }

  app.patch<{ Params: TaskEditParams; Body: unknown }>(
    TASK_ITEM_ROUTE,
    { schema: routeSchema, attachValidation: true },
    async (request, reply) => {
      if (request.validationError) {
        return reply.code(400).send({ error: TASK_EDIT_BODY_MESSAGE });
      }
      const parsed = parseTaskEditBody(request.body);
      if (!parsed.ok) {
        return reply.code(400).send({ error: parsed.error });
      }
      const id = request.params.id;
      if (!isTaskId(id)) {
        return reply.code(404).send({ error: TASK_NOT_FOUND_MESSAGE });
      }
      try {
        let task: Task | null = null;
        if (parsed.changes.title !== undefined) {
          task = await repository.updateTitle(id, parsed.changes.title);
          if (task === null) {
            return reply.code(404).send({ error: TASK_NOT_FOUND_MESSAGE });
          }
        }
        if (parsed.changes.done !== undefined) {
          task = await repository.setDone(id, parsed.changes.done);
          if (task === null) {
            return reply.code(404).send({ error: TASK_NOT_FOUND_MESSAGE });
          }
        }
        if (task === null) {
          return reply.code(404).send({ error: TASK_NOT_FOUND_MESSAGE });
        }
        return reply.code(200).send(toTaskDto(task));
      } catch (error: unknown) {
        request.log.error({ err: error }, 'Updating a task failed');
        return reply.code(500).send({ error: TASK_EDIT_INTERNAL_MESSAGE });
      }
    },
  );
}

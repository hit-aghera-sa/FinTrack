// src/server/todo-rename/rename-todo.ts
//
// PATCH /api/todos/:id: change a task's wording (and/or its done state, since the API has ONE PATCH route for a
// todo). The body is checked by hand so that unknown fields are REJECTED (Fastify's default Ajv setup would strip
// them silently) and every failure answers with the shared ApiErrorBody.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { TodoRepository } from '../../db/todo-repository.js';
import { apiError } from '../../models/api-error.js';
import type { Todo } from '../../models/todo.js';
import { validateTodoTitle } from '../../models/todo-validation.js';

/** The address of one todo. */
export const TODO_ITEM_PATH = '/api/todos/:id';

/** Request bodies are limited to 16 KB. */
export const TODO_PATCH_BODY_LIMIT = 16 * 1024;

/** The only fields a PATCH body may carry. */
export const TODO_PATCH_FIELDS = ['title', 'done'] as const;

export type TodoPatchField = (typeof TODO_PATCH_FIELDS)[number];

/** A checked PATCH body: the trimmed title and/or the done state. */
export interface TodoPatch {
  title?: string;
  done?: boolean;
}

export type TodoPatchParse = { ok: true; patch: TodoPatch } | { ok: false; message: string };

/** What this route needs from the data layer. */
export interface TodoRenameDeps {
  repository: Pick<TodoRepository, 'rename' | 'setDone'>;
}

export const RENAME_MESSAGES = {
  notObject: 'Send the change as a JSON object.',
  nothingToChange: 'Send a title or a done state to change.',
  doneNotBoolean: 'The done state must be true or false.',
  notFound: 'That task no longer exists.',
  invalidJson: 'The request body is not valid JSON.',
  tooLarge: 'The request body is larger than 16 KB.',
  unsupportedType: 'Send the change as JSON.',
  internal: 'Something went wrong and the change was not saved.',
} as const;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True when the id has the shape of a todo id (a UUID). Anything else cannot match a todo. */
export function isTodoId(id: string): boolean {
  return UUID_PATTERN.test(id);
}

function isPatchField(key: string): key is TodoPatchField {
  return (TODO_PATCH_FIELDS as readonly string[]).includes(key);
}

/** Check a PATCH body: a JSON object with `title` and/or `done`, nothing else. */
export function parseTodoPatch(body: unknown): TodoPatchParse {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, message: RENAME_MESSAGES.notObject };
  }
  const fields = new Map<string, unknown>(Object.entries(body));
  for (const key of fields.keys()) {
    if (!isPatchField(key)) {
      return { ok: false, message: `Unknown field: ${key}` };
    }
  }
  if (!fields.has('title') && !fields.has('done')) {
    return { ok: false, message: RENAME_MESSAGES.nothingToChange };
  }
  const patch: TodoPatch = {};
  if (fields.has('title')) {
    const checked = validateTodoTitle(fields.get('title'));
    if (!checked.ok) {
      return { ok: false, message: checked.message };
    }
    patch.title = checked.title;
  }
  if (fields.has('done')) {
    const done = fields.get('done');
    if (typeof done !== 'boolean') {
      return { ok: false, message: RENAME_MESSAGES.doneNotBoolean };
    }
    patch.done = done;
  }
  return { ok: true, patch };
}

/** Write the patch to the database. Null when the todo does not exist. */
export async function applyTodoPatch(
  repository: TodoRenameDeps['repository'],
  id: string,
  patch: TodoPatch,
): Promise<Todo | null> {
  let result: Todo | null = null;
  if (patch.title !== undefined) {
    result = await repository.rename(id, patch.title);
    if (result === null) {
      return null;
    }
  }
  if (patch.done !== undefined) {
    result = await repository.setDone(id, patch.done);
  }
  return result;
}

function idOf(params: unknown): string {
  if (typeof params === 'object' && params !== null && 'id' in params && typeof params.id === 'string') {
    return params.id;
  }
  return '';
}

function statusOf(error: Error): number {
  if ('statusCode' in error && typeof error.statusCode === 'number') {
    return error.statusCode;
  }
  return 500;
}

function clientMessageFor(status: number): string {
  if (status === 413) {
    return RENAME_MESSAGES.tooLarge;
  }
  if (status === 415) {
    return RENAME_MESSAGES.unsupportedType;
  }
  return RENAME_MESSAGES.invalidJson;
}

/** Route-level error handler: body parsing failures are 4xx validation errors, anything else is a logged 500. */
function sendRouteError(error: Error, request: FastifyRequest, reply: FastifyReply): void {
  const status = statusOf(error);
  if (status >= 400 && status < 500) {
    void reply.code(status).send(apiError('validation_failed', clientMessageFor(status)));
    return;
  }
  request.log.error({ err: error }, 'todo update failed');
  void reply.code(500).send(apiError('internal_error', RENAME_MESSAGES.internal));
}

/** Register PATCH /api/todos/:id on the server, backed by the given repository. */
export function registerTodoRenameRoutesWith(app: FastifyInstance, deps: TodoRenameDeps): void {
  if (app.hasRoute({ method: 'PATCH', url: TODO_ITEM_PATH })) {
    return;
  }
  app.route({
    method: 'PATCH',
    url: TODO_ITEM_PATH,
    bodyLimit: TODO_PATCH_BODY_LIMIT,
    errorHandler: sendRouteError,
    handler: async (request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> => {
      const id = idOf(request.params);
      if (!isTodoId(id)) {
        return reply.code(404).send(apiError('not_found', RENAME_MESSAGES.notFound));
      }
      const parsed = parseTodoPatch(request.body);
      if (!parsed.ok) {
        return reply.code(400).send(apiError('validation_failed', parsed.message));
      }
      try {
        const todo = await applyTodoPatch(deps.repository, id, parsed.patch);
        if (todo === null) {
          return reply.code(404).send(apiError('not_found', RENAME_MESSAGES.notFound));
        }
        return reply.code(200).send(todo);
      } catch (error: unknown) {
        request.log.error({ err: error }, 'todo update failed');
        return reply.code(500).send(apiError('internal_error', RENAME_MESSAGES.internal));
      }
    },
  });
}

// src/server/todo-done/set-todo-done.ts
//
// PATCH /api/todos/:id/done: mark a todo done or not done. The change is written to the database before the
// response is sent. The repository is passed in so the route can be exercised with Fastify inject.

import type { FastifyInstance } from 'fastify';
import { apiError } from '../../models/api-error.js';
import type { Todo } from '../../models/todo.js';

/** The route address, with its :id parameter. */
export const TODO_DONE_PATH = '/api/todos/:id/done';

/** The real address of one todo's done toggle. */
export function todoDonePath(id: string): string {
  return `/api/todos/${encodeURIComponent(id)}/done`;
}

/** Request bodies are limited to 16 KB. */
export const TODO_DONE_BODY_LIMIT = 16 * 1024;

export const TODO_DONE_MESSAGES = {
  notObject: 'Send a JSON body with a boolean "done".',
  doneNotBoolean: 'The field "done" must be true or false.',
  notFound: 'That task does not exist.',
  internal: 'The change was not saved. Please try again.',
} as const;

/** What the route needs from the data layer. */
export interface TodoDoneDeps {
  repository: {
    setDone(id: string, done: boolean): Promise<Todo | null>;
  };
}

export type SetTodoDoneBodyCheck = { ok: true; done: boolean } | { ok: false; message: string };

/** Check a request body: a JSON object whose only field is a boolean `done`. */
export function checkSetTodoDoneBody(body: unknown): SetTodoDoneBodyCheck {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, message: TODO_DONE_MESSAGES.notObject };
  }
  const record: Record<string, unknown> = { ...body };
  const unknownFields = Object.keys(record).filter((key: string) => key !== 'done');
  if (unknownFields.length > 0) {
    return { ok: false, message: `Unknown field "${unknownFields[0]}".` };
  }
  const done = record.done;
  if (typeof done !== 'boolean') {
    return { ok: false, message: TODO_DONE_MESSAGES.doneNotBoolean };
  }
  return { ok: true, done };
}

/** A database error that means the id matches no todo (missing record, or an id that is not a valid UUID). */
function isMissingRecordError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return false;
  }
  const code: unknown = error.code;
  return code === 'P2025' || code === 'P2023';
}

/** Register PATCH /api/todos/:id/done on the server. */
export function registerSetTodoDoneRoute(app: FastifyInstance, deps: TodoDoneDeps): void {
  app.patch<{ Params: { id: string }; Body: unknown }>(
    TODO_DONE_PATH,
    { bodyLimit: TODO_DONE_BODY_LIMIT },
    async (request, reply) => {
      const check = checkSetTodoDoneBody(request.body);
      if (!check.ok) {
        return reply.code(400).send(apiError('validation_failed', check.message));
      }
      const id = typeof request.params.id === 'string' ? request.params.id : '';
      if (id.length === 0) {
        return reply.code(404).send(apiError('not_found', TODO_DONE_MESSAGES.notFound));
      }
      try {
        const updated = await deps.repository.setDone(id, check.done);
        if (updated === null) {
          return reply.code(404).send(apiError('not_found', TODO_DONE_MESSAGES.notFound));
        }
        return reply.code(200).send(updated);
      } catch (error: unknown) {
        if (isMissingRecordError(error)) {
          return reply.code(404).send(apiError('not_found', TODO_DONE_MESSAGES.notFound));
        }
        request.log.error({ err: error, reqId: request.id }, 'Failed to set the done state of a todo');
        return reply.code(500).send(apiError('internal_error', TODO_DONE_MESSAGES.internal));
      }
    },
  );
}

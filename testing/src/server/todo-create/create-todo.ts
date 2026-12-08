// src/server/todo-create/create-todo.ts
//
// POST /api/todos: create a task from { title }.
// The title is trimmed and checked with the shared validateTodoTitle; the task is written to the database
// (done = false) before the 201 answer is sent. Every failure answers with the shared ApiErrorBody.

import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { TodoRepository } from '../../db/todo-repository.js';
import { apiError } from '../../models/api-error.js';
import type { ApiErrorBody } from '../../models/api-error.js';
import type { CreateTodoInput, Todo } from '../../models/todo.js';
import { validateTodoTitle } from '../../models/todo-validation.js';

/** The collection address this route answers on. */
export const TODOS_COLLECTION_PATH = '/api/todos';

/** Request bodies are limited to 16 KB. */
export const TODO_CREATE_BODY_LIMIT = 16 * 1024;

/** The only field a create request may carry. */
const ALLOWED_FIELDS: readonly string[] = ['title'];

export const TODO_CREATE_MESSAGES = {
  notObject: 'Send a JSON object with a title.',
  missingTitle: 'Enter some text for the task',
  tooLarge: 'The request is too large.',
  unsupportedMediaType: 'Send the task as JSON.',
  badRequest: 'The request could not be read. Send a JSON object with a title.',
  internal: 'The task was not saved. Please try again.',
} as const;

/** What the route needs from the data layer. */
export interface TodoCreateDeps {
  repository: Pick<TodoRepository, 'create'>;
}

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export type CreateBodyCheck = { ok: true; input: CreateTodoInput } | { ok: false; message: string };

/** Check a raw request body: a JSON object with only a valid title. */
export function checkCreateTodoBody(body: unknown): CreateBodyCheck {
  if (!isJsonObject(body)) {
    return { ok: false, message: TODO_CREATE_MESSAGES.notObject };
  }
  const unknownFields = Object.keys(body).filter((key: string) => !ALLOWED_FIELDS.includes(key));
  if (unknownFields.length > 0) {
    return { ok: false, message: `Unknown field: ${unknownFields.join(', ')}` };
  }
  if (!Object.prototype.hasOwnProperty.call(body, 'title')) {
    return { ok: false, message: TODO_CREATE_MESSAGES.missingTitle };
  }
  const result = validateTodoTitle(body.title);
  if (!result.ok) {
    return { ok: false, message: result.message };
  }
  return { ok: true, input: { title: result.title } };
}

function clientErrorMessage(code: string | undefined, status: number): string {
  if (status === 413 || code === 'FST_ERR_CTP_BODY_TOO_LARGE') {
    return TODO_CREATE_MESSAGES.tooLarge;
  }
  if (status === 415 || code === 'FST_ERR_CTP_INVALID_MEDIA_TYPE') {
    return TODO_CREATE_MESSAGES.unsupportedMediaType;
  }
  if (code === 'FST_ERR_CTP_EMPTY_JSON_BODY') {
    return TODO_CREATE_MESSAGES.notObject;
  }
  return TODO_CREATE_MESSAGES.badRequest;
}

/** Register POST /api/todos in its own scope, so its error answers do not affect other routes. */
export async function registerCreateTodoRoute(app: FastifyInstance, deps: TodoCreateDeps): Promise<void> {
  await app.register(async (scope) => {
    scope.setErrorHandler<FastifyError>((error, request, reply) => {
      const status = typeof error.statusCode === 'number' ? error.statusCode : 500;
      if (status >= 400 && status < 500) {
        const body: ApiErrorBody = apiError('validation_failed', clientErrorMessage(error.code, status));
        return reply.code(status).send(body);
      }
      request.log.error({ err: error, reqId: request.id }, 'Creating a task failed');
      const body: ApiErrorBody = apiError('internal_error', TODO_CREATE_MESSAGES.internal);
      return reply.code(500).send(body);
    });

    scope.post(
      TODOS_COLLECTION_PATH,
      { bodyLimit: TODO_CREATE_BODY_LIMIT },
      async (request: FastifyRequest, reply: FastifyReply) => {
        const check = checkCreateTodoBody(request.body);
        if (!check.ok) {
          const body: ApiErrorBody = apiError('validation_failed', check.message);
          return reply.code(400).send(body);
        }
        const todo: Todo = await deps.repository.create(check.input);
        return reply.code(201).send(todo);
      },
    );
  });
}

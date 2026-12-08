// src/server/todo-delete/delete-todo.ts
//
// DELETE /api/todos/:id — permanently removes one task. There is no archive, trash or undo.
// 204 once the row is deleted, 404 ('not_found') for an unknown id, 500 ('internal_error') when the database fails.

import type { FastifyInstance } from 'fastify';
import type { TodoRepository } from '../../db/todo-repository-core.js';
import { apiError } from '../../models/api-error.js';

/** The address of one task. */
export const TODO_ITEM_PATH = '/api/todos/:id';

export const TODO_DELETE_MESSAGES = {
  notFound: 'That task no longer exists.',
  failed: 'The task could not be deleted. Please try again.',
} as const;

/** What the delete route needs: a repository that can remove a todo by id. */
export interface TodoDeleteDeps {
  repository: Pick<TodoRepository, 'remove'>;
}

interface TodoIdParams {
  id: string;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True when the value has the shape of a server-generated todo id (a UUID). */
export function isTodoId(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

/** Register DELETE /api/todos/:id on the server, backed by the given repository. */
export function registerDeleteTodoRoute(app: FastifyInstance, deps: TodoDeleteDeps): void {
  app.delete<{ Params: TodoIdParams }>(TODO_ITEM_PATH, async (request, reply) => {
    const id = request.params.id;
    if (!isTodoId(id)) {
      return reply.code(404).send(apiError('not_found', TODO_DELETE_MESSAGES.notFound));
    }

    let removed: boolean;
    try {
      removed = await deps.repository.remove(id);
    } catch (error: unknown) {
      request.log.error(
        { err: error instanceof Error ? error.message : String(error), todoId: id },
        'todo delete failed',
      );
      return reply.code(500).send(apiError('internal_error', TODO_DELETE_MESSAGES.failed));
    }

    if (!removed) {
      return reply.code(404).send(apiError('not_found', TODO_DELETE_MESSAGES.notFound));
    }
    return reply.code(204).send();
  });
}

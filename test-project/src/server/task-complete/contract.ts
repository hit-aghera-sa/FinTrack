// src/server/task-complete/contract.ts
//
// The done-status API's address, body and error messages, written once. Framework-free so the client and the server
// can both import it.

/** The route as Fastify registers it. */
export const TASK_DONE_ROUTE = '/api/tasks/:id/done';

/** The address for one task's done status. */
export function taskDonePath(id: string): string {
  return `/api/tasks/${encodeURIComponent(id)}/done`;
}

/** What PUT /api/tasks/:id/done expects. */
export interface SetTaskDoneBody {
  done: boolean;
}

/** Every error answer of this route. */
export interface TaskDoneErrorBody {
  error: string;
}

export const TASK_NOT_FOUND_MESSAGE = 'Task not found';
export const DONE_BODY_NOT_OBJECT_MESSAGE = 'Request body must be a JSON object with a done field.';
export const DONE_REQUIRED_MESSAGE = 'done is required and must be true or false.';
export const TASK_DONE_FAILED_MESSAGE = "Couldn't update the task.";

/** The message for a field the body must not carry. */
export function unknownFieldMessage(field: string): string {
  return `Unknown field: ${field}.`;
}

export type DoneBodyParseResult = { ok: true; done: boolean } | { ok: false; error: string };

/** The JSON schema of the request body: an object with exactly one required boolean, done. */
export const SET_TASK_DONE_BODY_SCHEMA = {
  type: 'object',
  required: ['done'],
  additionalProperties: false,
  properties: {
    done: { type: 'boolean' },
  },
} as const;

/**
 * Checks a request body strictly against SET_TASK_DONE_BODY_SCHEMA, with no type coercion. A string "true" or a
 * number 1 is not a boolean and is refused.
 */
export function parseDoneBody(body: unknown): DoneBodyParseResult {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, error: DONE_BODY_NOT_OBJECT_MESSAGE };
  }
  const record = body as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (key !== 'done') {
      return { ok: false, error: unknownFieldMessage(key) };
    }
  }
  const done = record.done;
  if (typeof done !== 'boolean') {
    return { ok: false, error: DONE_REQUIRED_MESSAGE };
  }
  return { ok: true, done };
}

// src/features/tasks/my-tasks-model.ts
//
// The pure rules of the My Tasks screen, shared by the useMyTasks hook and the screen behaviour: newest-first order,
// the remaining count and its words, and the messages a failed change shows.
import { ApiError } from '../../core/http.js';
import type { Todo } from '../../models/todo.js';

/** A task as a control on the screen knows it. */
export interface TaskRef {
  readonly id: string;
  readonly title: string;
}

export const NOT_SAVED_MESSAGE = 'The change was not saved. Please try again.';
export const TASK_GONE_MESSAGE = 'This task was already deleted, so the change was not saved.';
export const LOAD_FAILED_MESSAGE = 'Your tasks could not be loaded. Please try again.';

interface Ranked {
  readonly todo: Todo;
  readonly index: number;
}

/** Newest first by creation time; todos created at the same moment keep the reverse of the order they came in. */
export function orderNewestFirst(todos: readonly Todo[]): Todo[] {
  return todos
    .map((todo: Todo, index: number): Ranked => ({ todo, index }))
    .sort((a: Ranked, b: Ranked): number => {
      const diff = Date.parse(b.todo.createdAt) - Date.parse(a.todo.createdAt);
      if (!Number.isNaN(diff) && diff !== 0) return diff;
      return b.index - a.index;
    })
    .map((entry: Ranked): Todo => entry.todo);
}

/** How many tasks are not done. */
export function countRemaining(todos: readonly Todo[]): number {
  return todos.filter((todo: Todo) => !todo.done).length;
}

/** The count line: "1 task left", otherwise "N tasks left". */
export function remainingLabel(count: number): string {
  return count === 1 ? '1 task left' : `${count} tasks left`;
}

/** The list with one todo replaced by the server's copy, in place. */
export function replaceTodo(todos: readonly Todo[], saved: Todo): Todo[] {
  return todos.map((todo: Todo) => (todo.id === saved.id ? saved : todo));
}

/** The list without one todo. */
export function withoutTodo(todos: readonly Todo[], id: string): Todo[] {
  return todos.filter((todo: Todo) => todo.id !== id);
}

/** Whether the server said the todo no longer exists. */
export function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && (error.code === 'not_found' || error.status === 404);
}

/** Whether the server refused the value the person typed. */
export function isValidationFailure(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'validation_failed';
}

/** The inline message for a change that was not saved. */
export function changeFailedMessage(error: unknown): string {
  if (isNotFound(error)) return TASK_GONE_MESSAGE;
  if (error instanceof ApiError && error.message.trim() !== '') return error.message;
  return NOT_SAVED_MESSAGE;
}

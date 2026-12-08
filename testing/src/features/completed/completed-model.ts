// src/features/completed/completed-model.ts
//
// The pure rules of the Completed tasks page: how progress is counted and worded, which tasks are listed and in what
// order, and what a person reads when a change cannot be saved.
import { ApiError } from '../../core/http.js';
import type { Todo } from '../../models/todo.js';

/** The page's own address. */
export const COMPLETED_PATH = '/completed';

/** The approved My Tasks screen, where tasks are added and ticked off. */
export const MY_TASKS_PATH = '/';

/** The page's title, shown as its heading. */
export const COMPLETED_PAGE_TITLE = 'Completed tasks';

/** The visible wording of each row's control. */
export const MARK_NOT_DONE_LABEL = 'Mark as not done';

export const COMPLETED_MESSAGES = {
  intro: 'Every task you tick off is kept here. Choose \u201cmark as not done\u201d to move one back to your list.',
  loading: 'Loading your finished tasks\u2026',
  loadFailed: 'Your finished tasks could not be loaded. Check your connection and try again.',
  notSaved: 'The change was not saved. Please try again.',
  gone: 'That task was already deleted elsewhere, so it has been taken off this page.',
  noTasks: 'You have no tasks yet. Add one on My Tasks and tick it off when it is done.',
  noneFinished: 'Nothing is finished yet. Tick a task off on My Tasks and it will be kept here.',
  saving: 'Saving\u2026',
} as const;

/** How far through the list the person is. */
export interface Progress {
  done: number;
  total: number;
  /** 0 to 100, rounded; 0 when there are no tasks. */
  percent: number;
}

/** Count the finished tasks against all tasks. */
export function progressOf(todos: readonly Todo[]): Progress {
  const total = todos.length;
  const done = todos.filter((todo: Todo) => todo.done).length;
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);
  return { done, total, percent };
}

/** The progress line: "X of Y done". */
export function progressLabel(progress: Progress): string {
  return `${progress.done} of ${progress.total} done`;
}

function timeOf(value: string): number {
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

/** The finished tasks, newest first (the same order as My Tasks). */
export function finishedTasks(todos: readonly Todo[]): Todo[] {
  return todos
    .filter((todo: Todo) => todo.done)
    .sort((a: Todo, b: Todo) => {
      const byTime = timeOf(b.createdAt) - timeOf(a.createdAt);
      return byTime !== 0 ? byTime : a.id.localeCompare(b.id);
    });
}

/** The list with one todo replaced by the server's saved copy. */
export function replaceTodo(todos: readonly Todo[], saved: Todo): Todo[] {
  return todos.map((todo: Todo) => (todo.id === saved.id ? saved : todo));
}

/** The list without one todo. */
export function withoutTodo(todos: readonly Todo[], id: string): Todo[] {
  return todos.filter((todo: Todo) => todo.id !== id);
}

/** Whether a failed change means the task no longer exists on the server. */
export function isGone(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.code === 'not_found');
}

/** What the person reads when marking a task as not done fails. */
export function failureMessage(error: unknown): string {
  return isGone(error) ? COMPLETED_MESSAGES.gone : COMPLETED_MESSAGES.notSaved;
}

/** What the page says when there is nothing to list, or null when there are finished tasks. */
export function emptyMessage(progress: Progress): string | null {
  if (progress.total === 0) return COMPLETED_MESSAGES.noTasks;
  if (progress.done === 0) return COMPLETED_MESSAGES.noneFinished;
  return null;
}

/** The notice after a task has been moved back. */
export function movedBackNotice(title: string): string {
  return `\u201c${title}\u201d is back on My Tasks as not done.`;
}

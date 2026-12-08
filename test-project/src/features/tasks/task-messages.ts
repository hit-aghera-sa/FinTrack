// src/features/tasks/task-messages.ts
//
// The words the My Tasks screen shows, exactly as the approved Scope of Work spells them.

/** Shown when the list cannot be loaded (SoW 3.4). */
export const LOAD_FAILED_MESSAGE = "Couldn't load your tasks.";

/** Shown when adding or editing a task fails (SoW 3.3, 3.5). */
export const SAVE_FAILED_MESSAGE = "Couldn't save the task. Please try again.";

/** Shown when ticking or unticking a task fails (SoW 3.8). */
export const UPDATE_FAILED_MESSAGE = "Couldn't update the task.";

/** Shown when deleting a task fails. */
export const DELETE_FAILED_MESSAGE = "Couldn't delete the task. Please try again.";

/** Shown when the task was already removed, for example in another tab (SoW 3.8). */
export const TASK_GONE_MESSAGE = 'That task no longer exists.';

/** "{n} tasks left to do", or "1 task left to do" for one task (SoW 3.7). */
export function remainingText(remaining: number): string {
  return remaining === 1 ? '1 task left to do' : `${remaining} tasks left to do`;
}

/** The badge beside the counter: how many tasks the list holds. */
export function totalText(total: number): string {
  return `${total} total`;
}

/** The accessible name of a task's checkbox (SoW 3.7). */
export function markDoneLabel(title: string): string {
  return `Mark '${title}' as done`;
}

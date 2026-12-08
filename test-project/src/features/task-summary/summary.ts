// src/features/task-summary/summary.ts
//
// The progress summary of the task list: how many tasks there are, how many are done, how many are still open and
// how far through the list the person is. Pure functions only, so the page and its tests share one calculation.
import type { TaskDto } from '../../models/task.js';

/** How far through the list the person is. */
export interface TaskProgressSummary {
  total: number;
  done: number;
  open: number;
  /** Whole-number percentage of tasks done, 0-100. Only 100 when every task is done. */
  percentComplete: number;
}

/** Shown when the tasks cannot be loaded. */
export const SUMMARY_LOAD_FAILED_MESSAGE = "Couldn't load your tasks. Please try again.";

/** Shown when there are no tasks yet. */
export const SUMMARY_EMPTY_MESSAGE =
  'You have no tasks yet. Add your first task on My Tasks and your progress will show here.';

/** Shown while the tasks are loading. */
export const SUMMARY_LOADING_MESSAGE = 'Loading your tasks…';

/** Counts the tasks and works out the percentage complete (rounded down, never 100 until all are done). */
export function summariseTasks(tasks: readonly Pick<TaskDto, 'done'>[]): TaskProgressSummary {
  const total = tasks.length;
  const done = tasks.filter((task: Pick<TaskDto, 'done'>) => task.done).length;
  const open = total - done;
  const percentComplete = total === 0 ? 0 : Math.floor((done / total) * 100);
  return { total, done, open, percentComplete };
}

/** "1 task" or "{n} tasks". */
export function taskCountText(count: number): string {
  return count === 1 ? '1 task' : `${count} tasks`;
}

/** "{done} of {total} tasks done". */
export function progressSentence(summary: TaskProgressSummary): string {
  const noun = summary.total === 1 ? 'task' : 'tasks';
  return `${summary.done} of ${summary.total} ${noun} done`;
}

/** "{n}% complete". */
export function percentText(summary: TaskProgressSummary): string {
  return `${summary.percentComplete}% complete`;
}

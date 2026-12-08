// src/models/index.ts — the shared models barrel.

export {
  TASK_TITLE_MAX_LENGTH,
  TASK_TITLE_BLANK_MESSAGE,
  TASK_TITLE_NOT_TEXT_MESSAGE,
  TASK_TITLE_TOO_LONG_MESSAGE,
  parseTaskTitle,
  toTaskDto,
  isTaskId,
} from './task.js';
export type { Task, CreateTaskInput, TaskDto, TitleParseResult } from './task.js';
export type { TaskRepository } from './task-repository.js';

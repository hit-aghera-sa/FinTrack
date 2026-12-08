import { describe, expect, it } from 'vitest';
import { ApiError } from '../../core/http.js';
import type { Todo } from '../../models/todo.js';
import {
  COMPLETED_MESSAGES,
  emptyMessage,
  failureMessage,
  finishedTasks,
  isGone,
  movedBackNotice,
  progressLabel,
  progressOf,
  replaceTodo,
  withoutTodo,
} from './completed-model.js';

function todo(id: string, title: string, done: boolean, createdAt: string): Todo {
  return { id, title, done, createdAt, updatedAt: createdAt };
}

const plants = todo('a', 'Water the plants', true, '2025-03-01T09:00:00.000Z');
const milk = todo('b', 'Buy oat milk', false, '2025-03-02T09:00:00.000Z');
const dentist = todo('c', 'Call the dentist', true, '2025-03-03T09:00:00.000Z');

describe('progressOf and progressLabel', () => {
  it('counts done tasks against all tasks', () => {
    const progress = progressOf([plants, milk, dentist]);
    expect(progress).toEqual({ done: 2, total: 3, percent: 67 });
    expect(progressLabel(progress)).toBe('2 of 3 done');
  });

  it('reports zero progress for an empty list', () => {
    const progress = progressOf([]);
    expect(progress).toEqual({ done: 0, total: 0, percent: 0 });
    expect(progressLabel(progress)).toBe('0 of 0 done');
  });
});

describe('finishedTasks', () => {
  it('keeps only done tasks, newest first', () => {
    const titles = finishedTasks([plants, milk, dentist]).map((item: Todo) => item.title);
    expect(titles).toEqual(['Call the dentist', 'Water the plants']);
  });
});

describe('replaceTodo and withoutTodo', () => {
  it('replaces a todo by id', () => {
    const saved: Todo = { ...plants, done: false };
    expect(replaceTodo([plants, milk], saved)).toEqual([saved, milk]);
  });

  it('removes a todo by id', () => {
    expect(withoutTodo([plants, milk], 'a')).toEqual([milk]);
  });
});

describe('failure messages', () => {
  it('treats a 404 as a task deleted elsewhere', () => {
    const error = new ApiError(404, 'not_found', 'Not found');
    expect(isGone(error)).toBe(true);
    expect(failureMessage(error)).toBe(COMPLETED_MESSAGES.gone);
  });

  it('treats other failures as not saved', () => {
    expect(isGone(new ApiError(500, 'internal_error', 'Broken'))).toBe(false);
    expect(failureMessage(new ApiError(0, 'network_error', 'Offline'))).toBe(COMPLETED_MESSAGES.notSaved);
    expect(failureMessage(new Error('anything'))).toBe(COMPLETED_MESSAGES.notSaved);
  });
});

describe('emptyMessage', () => {
  it('says there are no tasks at all', () => {
    expect(emptyMessage(progressOf([]))).toBe(COMPLETED_MESSAGES.noTasks);
  });

  it('says nothing is finished yet', () => {
    expect(emptyMessage(progressOf([milk]))).toBe(COMPLETED_MESSAGES.noneFinished);
  });

  it('is null when something is finished', () => {
    expect(emptyMessage(progressOf([plants, milk]))).toBeNull();
  });
});

describe('movedBackNotice', () => {
  it('names the task', () => {
    expect(movedBackNotice('Water the plants')).toContain('Water the plants');
  });
});

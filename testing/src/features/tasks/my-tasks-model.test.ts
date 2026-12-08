import { describe, expect, it } from 'vitest';
import { ApiError, NETWORK_ERROR_CODE, NETWORK_ERROR_MESSAGE } from '../../core/http.js';
import type { Todo } from '../../models/todo.js';
import {
  changeFailedMessage,
  countRemaining,
  isNotFound,
  isValidationFailure,
  NOT_SAVED_MESSAGE,
  orderNewestFirst,
  remainingLabel,
  replaceTodo,
  TASK_GONE_MESSAGE,
  withoutTodo,
} from './my-tasks-model.js';

function todo(id: string, title: string, createdAt: string, done = false): Todo {
  return { id, title, done, createdAt, updatedAt: createdAt };
}

const older = todo('task-a', 'Water the plants', '2025-03-01T09:00:00.000Z');
const middle = todo('task-b', 'Renew car insurance', '2025-03-02T09:00:00.000Z', true);
const newer = todo('task-c', 'Book dentist appointment', '2025-03-03T09:00:00.000Z');

describe('orderNewestFirst', () => {
  it('puts the newest todo first', () => {
    expect(orderNewestFirst([older, middle, newer]).map((t: Todo) => t.id)).toEqual(['task-c', 'task-b', 'task-a']);
  });

  it('keeps same-time todos in reverse arrival order', () => {
    const first = todo('task-x', 'First', '2025-03-01T09:00:00.000Z');
    const second = todo('task-y', 'Second', '2025-03-01T09:00:00.000Z');
    expect(orderNewestFirst([first, second]).map((t: Todo) => t.id)).toEqual(['task-y', 'task-x']);
  });
});

describe('remaining count', () => {
  it('counts tasks that are not done', () => {
    expect(countRemaining([older, middle, newer])).toBe(2);
  });

  it('says task or tasks', () => {
    expect(remainingLabel(1)).toBe('1 task left');
    expect(remainingLabel(0)).toBe('0 tasks left');
    expect(remainingLabel(4)).toBe('4 tasks left');
  });
});

describe('row updates', () => {
  it('replaces a todo in place', () => {
    const renamed = { ...middle, title: 'Renew home insurance' };
    expect(replaceTodo([newer, middle, older], renamed).map((t: Todo) => t.title)).toEqual([
      'Book dentist appointment',
      'Renew home insurance',
      'Water the plants',
    ]);
  });

  it('removes a todo', () => {
    expect(withoutTodo([newer, middle, older], 'task-b').map((t: Todo) => t.id)).toEqual(['task-c', 'task-a']);
  });
});

describe('failure messages', () => {
  it('says a deleted task could not be changed', () => {
    const gone = new ApiError(404, 'not_found', 'No task with that id.');
    expect(isNotFound(gone)).toBe(true);
    expect(changeFailedMessage(gone)).toBe(TASK_GONE_MESSAGE);
  });

  it('passes on the server message', () => {
    const offline = new ApiError(0, NETWORK_ERROR_CODE, NETWORK_ERROR_MESSAGE);
    expect(changeFailedMessage(offline)).toBe(NETWORK_ERROR_MESSAGE);
    expect(isNotFound(offline)).toBe(false);
  });

  it('recognises a validation failure', () => {
    expect(isValidationFailure(new ApiError(400, 'validation_failed', 'Enter some text for the task'))).toBe(true);
  });

  it('falls back to a generic message', () => {
    expect(changeFailedMessage(new Error('boom'))).toBe(NOT_SAVED_MESSAGE);
  });
});

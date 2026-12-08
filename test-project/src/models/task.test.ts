import { describe, it, expect } from 'vitest';
import {
  TASK_TITLE_BLANK_MESSAGE,
  TASK_TITLE_MAX_LENGTH,
  TASK_TITLE_NOT_TEXT_MESSAGE,
  TASK_TITLE_TOO_LONG_MESSAGE,
  isTaskId,
  parseTaskTitle,
  toTaskDto,
} from './task.js';
import type { Task } from './task.js';

describe('parseTaskTitle', () => {
  it('trims and accepts a normal title', () => {
    expect(parseTaskTitle('  Water the plants  ')).toEqual({ ok: true, title: 'Water the plants' });
  });

  it('rejects values that are not strings', () => {
    expect(parseTaskTitle(undefined)).toEqual({ ok: false, error: TASK_TITLE_NOT_TEXT_MESSAGE });
    expect(parseTaskTitle(null)).toEqual({ ok: false, error: TASK_TITLE_NOT_TEXT_MESSAGE });
    expect(parseTaskTitle(42)).toEqual({ ok: false, error: TASK_TITLE_NOT_TEXT_MESSAGE });
    expect(parseTaskTitle({ title: 'Nested' })).toEqual({ ok: false, error: TASK_TITLE_NOT_TEXT_MESSAGE });
  });

  it('rejects blank and whitespace-only titles', () => {
    expect(parseTaskTitle('')).toEqual({ ok: false, error: TASK_TITLE_BLANK_MESSAGE });
    expect(parseTaskTitle('   \t\n ')).toEqual({ ok: false, error: TASK_TITLE_BLANK_MESSAGE });
  });

  it('uses the approved blank-title wording', () => {
    expect(TASK_TITLE_BLANK_MESSAGE).toBe("Task title can't be blank.");
  });

  it('accepts a title of exactly the maximum length', () => {
    const title = 'a'.repeat(TASK_TITLE_MAX_LENGTH);
    expect(parseTaskTitle(title)).toEqual({ ok: true, title });
  });

  it('rejects a title one character over the maximum', () => {
    const title = 'a'.repeat(TASK_TITLE_MAX_LENGTH + 1);
    expect(parseTaskTitle(title)).toEqual({ ok: false, error: TASK_TITLE_TOO_LONG_MESSAGE });
  });

  it('measures the length after trimming', () => {
    const core = 'b'.repeat(TASK_TITLE_MAX_LENGTH);
    expect(parseTaskTitle(`   ${core}   `)).toEqual({ ok: true, title: core });
  });
});

describe('toTaskDto', () => {
  it('maps createdAt to an ISO string and keeps the other fields', () => {
    const task: Task = {
      id: '3f1c2b9e-5a7d-4c1e-9b2a-1d2e3f4a5b6c',
      title: 'Renew library books',
      done: true,
      createdAt: new Date('2026-12-04T09:00:00.000Z'),
    };
    expect(toTaskDto(task)).toEqual({
      id: '3f1c2b9e-5a7d-4c1e-9b2a-1d2e3f4a5b6c',
      title: 'Renew library books',
      done: true,
      createdAt: '2026-12-04T09:00:00.000Z',
      updatedAt: '2026-12-04T09:00:00.000Z',
    });
  });

  it('copies only the public fields', () => {
    const stored = {
      id: '3f1c2b9e-5a7d-4c1e-9b2a-1d2e3f4a5b6d',
      title: 'Water the plants',
      done: false,
      createdAt: new Date('2026-12-05T09:00:00.000Z'),
      updatedAt: new Date('2026-12-06T09:00:00.000Z'),
    };
    expect(Object.keys(toTaskDto(stored)).sort()).toEqual(['createdAt', 'done', 'id', 'title', 'updatedAt']);
    expect(toTaskDto(stored).updatedAt).toBe('2026-12-06T09:00:00.000Z');
  });
});

describe('isTaskId', () => {
  it('accepts a UUID and rejects other values', () => {
    expect(isTaskId('3f1c2b9e-5a7d-4c1e-9b2a-1d2e3f4a5b6c')).toBe(true);
    expect(isTaskId('not-an-id')).toBe(false);
    expect(isTaskId(undefined)).toBe(false);
  });
});

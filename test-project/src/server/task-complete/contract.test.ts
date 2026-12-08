import { describe, it, expect } from 'vitest';
import {
  DONE_BODY_NOT_OBJECT_MESSAGE,
  DONE_REQUIRED_MESSAGE,
  parseDoneBody,
  taskDonePath,
  unknownFieldMessage,
} from './contract.js';

describe('parseDoneBody', () => {
  it('accepts true and false', () => {
    expect(parseDoneBody({ done: true })).toEqual({ ok: true, done: true });
    expect(parseDoneBody({ done: false })).toEqual({ ok: true, done: false });
  });

  it('refuses a missing or non-boolean done', () => {
    expect(parseDoneBody({})).toEqual({ ok: false, error: DONE_REQUIRED_MESSAGE });
    expect(parseDoneBody({ done: 'true' })).toEqual({ ok: false, error: DONE_REQUIRED_MESSAGE });
    expect(parseDoneBody({ done: 1 })).toEqual({ ok: false, error: DONE_REQUIRED_MESSAGE });
    expect(parseDoneBody({ done: null })).toEqual({ ok: false, error: DONE_REQUIRED_MESSAGE });
  });

  it('refuses a body that is not an object', () => {
    expect(parseDoneBody(undefined)).toEqual({ ok: false, error: DONE_BODY_NOT_OBJECT_MESSAGE });
    expect(parseDoneBody(null)).toEqual({ ok: false, error: DONE_BODY_NOT_OBJECT_MESSAGE });
    expect(parseDoneBody([true])).toEqual({ ok: false, error: DONE_BODY_NOT_OBJECT_MESSAGE });
    expect(parseDoneBody('done')).toEqual({ ok: false, error: DONE_BODY_NOT_OBJECT_MESSAGE });
  });

  it('refuses unknown fields', () => {
    expect(parseDoneBody({ done: true, title: 'Other' })).toEqual({
      ok: false,
      error: unknownFieldMessage('title'),
    });
  });
});

describe('taskDonePath', () => {
  it('builds the address for a task', () => {
    expect(taskDonePath('abc')).toBe('/api/tasks/abc/done');
  });
});

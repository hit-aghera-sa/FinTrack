import { describe, it, expect } from 'vitest';
import {
  TODO_TITLE_MAX_LENGTH,
  TODO_TITLE_MESSAGES,
  todoTitleLength,
  validateTodoTitle,
} from './todo-validation.js';

describe('validateTodoTitle', () => {
  it('accepts a title and trims surrounding whitespace', () => {
    expect(validateTodoTitle('  Buy milk \n')).toEqual({ ok: true, title: 'Buy milk' });
  });

  it('rejects a value that is not a string', () => {
    expect(validateTodoTitle(42)).toEqual({ ok: false, message: TODO_TITLE_MESSAGES.notText });
    expect(validateTodoTitle(undefined)).toEqual({ ok: false, message: TODO_TITLE_MESSAGES.notText });
    expect(validateTodoTitle(null)).toEqual({ ok: false, message: TODO_TITLE_MESSAGES.notText });
  });

  it('rejects an empty title', () => {
    expect(validateTodoTitle('')).toEqual({ ok: false, message: 'Enter some text for the task' });
  });

  it('rejects a whitespace-only title', () => {
    expect(validateTodoTitle('   \t  ')).toEqual({ ok: false, message: TODO_TITLE_MESSAGES.empty });
  });

  it('accepts a title of exactly the maximum length', () => {
    const title = 'a'.repeat(TODO_TITLE_MAX_LENGTH);
    expect(validateTodoTitle(title)).toEqual({ ok: true, title });
  });

  it('rejects a title over the maximum length', () => {
    const title = 'a'.repeat(TODO_TITLE_MAX_LENGTH + 1);
    expect(validateTodoTitle(title)).toEqual({ ok: false, message: TODO_TITLE_MESSAGES.tooLong });
  });

  it('measures length after trimming', () => {
    const title = `  ${'b'.repeat(TODO_TITLE_MAX_LENGTH)}  `;
    expect(validateTodoTitle(title)).toEqual({ ok: true, title: 'b'.repeat(TODO_TITLE_MAX_LENGTH) });
  });

  it('counts characters, not UTF-16 units', () => {
    expect(todoTitleLength('\u{1F600}x')).toBe(2);
    const title = '\u{1F600}'.repeat(TODO_TITLE_MAX_LENGTH);
    expect(validateTodoTitle(title).ok).toBe(true);
  });

  it('has a maximum length of 200', () => {
    expect(TODO_TITLE_MAX_LENGTH).toBe(200);
  });
});

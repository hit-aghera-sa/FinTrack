// src/models/todo-validation.ts
//
// The one title rule shared by the API and the UI.

export const TODO_TITLE_MAX_LENGTH = 200 as const;

export type TitleValidation = { ok: true; title: string } | { ok: false; message: string };

export const TODO_TITLE_MESSAGES = {
  notText: 'The task title must be text.',
  empty: 'Enter some text for the task',
  tooLong: `Keep the task to ${TODO_TITLE_MAX_LENGTH} characters or fewer`,
} as const;

/** Length in characters (code points), the way PostgreSQL counts a varchar. */
export function todoTitleLength(title: string): number {
  return Array.from(title).length;
}

/** Trim the title and check it: 1 to TODO_TITLE_MAX_LENGTH characters after trimming. */
export function validateTodoTitle(raw: unknown): TitleValidation {
  if (typeof raw !== 'string') {
    return { ok: false, message: TODO_TITLE_MESSAGES.notText };
  }
  const title = raw.trim();
  if (title.length === 0) {
    return { ok: false, message: TODO_TITLE_MESSAGES.empty };
  }
  if (todoTitleLength(title) > TODO_TITLE_MAX_LENGTH) {
    return { ok: false, message: TODO_TITLE_MESSAGES.tooLong };
  }
  return { ok: true, title };
}

// src/models/task.ts
//
// The shared Task domain types. Framework-free (no Prisma, no Node built-ins) so the browser bundle, the server and
// the tests can all import it. Every other lane imports these names; none re-declares them.
/**
 * The longest title, in characters after trimming. The approved Scope of Work (3.2) sets 1-500 characters; the UI's
 * title input uses this constant as its maxLength and the server rejects anything longer.
 */
export const TASK_TITLE_MAX_LENGTH = 500;
/** Shown when a blank or whitespace-only title is submitted (Scope of Work 3.2). */
export const TASK_TITLE_BLANK_MESSAGE = "Task title can't be blank.";
/** Returned when the title is not a string at all. */
export const TASK_TITLE_NOT_TEXT_MESSAGE = 'Task title must be text.';
/** Returned when the trimmed title is longer than TASK_TITLE_MAX_LENGTH. */
export const TASK_TITLE_TOO_LONG_MESSAGE = `Task title must be ${TASK_TITLE_MAX_LENGTH} characters or fewer.`;
/**
 * Checks a title the way adding and editing both require: it must be a string, it is trimmed of leading and trailing
 * whitespace, and the trimmed value must be 1 to TASK_TITLE_MAX_LENGTH characters long.
 */
export function parseTaskTitle(raw) {
    if (typeof raw !== 'string') {
        return { ok: false, error: TASK_TITLE_NOT_TEXT_MESSAGE };
    }
    const title = raw.trim();
    if (title.length === 0) {
        return { ok: false, error: TASK_TITLE_BLANK_MESSAGE };
    }
    if (title.length > TASK_TITLE_MAX_LENGTH) {
        return { ok: false, error: TASK_TITLE_TOO_LONG_MESSAGE };
    }
    return { ok: true, title };
}
/** Maps a stored task to its API shape, copying only the public fields: the title, the done state and the timestamps. */
export function toTaskDto(task) {
    return {
        id: task.id,
        title: task.title,
        done: task.done,
        createdAt: task.createdAt.toISOString(),
        updatedAt: (task.updatedAt ?? task.createdAt).toISOString(),
    };
}
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** True when the value has the shape of a task id (a UUID). */
export function isTaskId(value) {
    return typeof value === 'string' && UUID_PATTERN.test(value);
}

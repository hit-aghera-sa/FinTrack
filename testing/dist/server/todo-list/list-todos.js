// src/server/todo-list/list-todos.ts
//
// GET /api/todos: every stored task, read straight from the database through the todo repository.
// The repository is handed in, so the route can be exercised with Fastify inject and a stub.
import { apiError } from '../../models/api-error.js';
/** The address of the task list. */
export const TODOS_PATH = '/api/todos';
/** The order the list is answered in (the pinned contract: oldest first, id breaks ties). */
export const TODO_LIST_ORDER = 'oldest-first';
function compareText(a, b) {
    if (a < b)
        return -1;
    if (a > b)
        return 1;
    return 0;
}
/** Compare two todos oldest first: by createdAt, then by id. */
export function compareOldestFirst(a, b) {
    const left = Date.parse(a.createdAt);
    const right = Date.parse(b.createdAt);
    let byTime;
    if (Number.isNaN(left) || Number.isNaN(right)) {
        byTime = compareText(a.createdAt, b.createdAt);
    }
    else {
        byTime = left - right;
    }
    if (byTime !== 0)
        return byTime < 0 ? -1 : 1;
    return compareText(a.id, b.id);
}
/** A sorted copy of the todos in the list's order; the input is left untouched. */
export function orderTodos(todos) {
    const sorted = [...todos].sort(compareOldestFirst);
    return TODO_LIST_ORDER === 'oldest-first' ? sorted : sorted.reverse();
}
/** Register GET /api/todos with the given repository. */
export async function registerTodoListRoutesWith(app, deps) {
    app.get(TODOS_PATH, async (request, reply) => {
        try {
            const todos = await deps.repository.list();
            return reply.code(200).header('cache-control', 'no-store').send(orderTodos(todos));
        }
        catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            request.log.error({ err: error }, `Listing the tasks failed: ${message}`);
            return reply
                .code(500)
                .header('cache-control', 'no-store')
                .send(apiError('internal_error', 'The tasks could not be loaded. Try again shortly.'));
        }
    });
}

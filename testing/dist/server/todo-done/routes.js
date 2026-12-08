import { todoRepository } from '../../db/todo-repository.js';
import { registerSetTodoDoneRoute } from './set-todo-done.js';
/** Every /api route of todo-done, registered on the server. */
export async function registerTodoDoneRoutes(app) {
    registerSetTodoDoneRoute(app, { repository: todoRepository });
}

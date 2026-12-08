import { todoRepository } from '../../db/todo-repository.js';
import { registerTodoListRoutesWith } from './list-todos.js';
/** Every /api route of todo-list, registered on the server: GET /api/todos -> 200 Todo[] (oldest first). */
export async function registerTodoListRoutes(app) {
    await registerTodoListRoutesWith(app, { repository: todoRepository });
}

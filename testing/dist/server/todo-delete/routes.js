import { todoRepository } from '../../db/todo-repository.js';
import { registerDeleteTodoRoute } from './delete-todo.js';
/** Every /api route of todo-delete, registered on the server: DELETE /api/todos/:id -> 204 | 404 ApiErrorBody. */
export async function registerTodoDeleteRoutes(app) {
    registerDeleteTodoRoute(app, { repository: todoRepository });
}

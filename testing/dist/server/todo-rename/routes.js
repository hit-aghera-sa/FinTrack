import { todoRepository } from '../../db/todo-repository.js';
import { registerTodoRenameRoutesWith } from './rename-todo.js';
/** Every /api route of todo-rename, registered on the server: PATCH /api/todos/:id. */
export async function registerTodoRenameRoutes(app) {
    registerTodoRenameRoutesWith(app, { repository: todoRepository });
}

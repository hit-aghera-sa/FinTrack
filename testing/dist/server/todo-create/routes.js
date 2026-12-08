import { todoRepository } from '../../db/todo-repository.js';
import { registerCreateTodoRoute } from './create-todo.js';
/** Every /api route of todo-create, registered on the server. */
export async function registerTodoCreateRoutes(app) {
    await registerCreateTodoRoute(app, { repository: todoRepository });
}

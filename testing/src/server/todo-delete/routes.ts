// src/server/todo-delete/routes.ts
//
// SEEDED by the engine. The SHAPE is fixed and the BODY is yours (the lane that owns src/server/todo-delete/).
//
// src/server/app.ts is generated and FIXED: it calls registerTodoDeleteRoutes(app) once, after GET /api/health and before
// the built client. Register every /api route of this feature here (app.get, app.post, ...) and keep the code they
// call in this folder or in src/db. Never rename registerTodoDeleteRoutes, never change its parameters, and never register
// these routes anywhere else: src/server/app.ts imports exactly this function from this file. A plugin the whole
// server needs (cookies, CORS) is registered here with fastify-plugin.
import type { FastifyInstance } from 'fastify';
import { todoRepository } from '../../db/todo-repository.js';
import { registerDeleteTodoRoute } from './delete-todo.js';

/** Every /api route of todo-delete, registered on the server: DELETE /api/todos/:id -> 204 | 404 ApiErrorBody. */
export async function registerTodoDeleteRoutes(app: FastifyInstance): Promise<void> {
  registerDeleteTodoRoute(app, { repository: todoRepository });
}

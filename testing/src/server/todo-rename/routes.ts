// src/server/todo-rename/routes.ts
//
// SEEDED by the engine. The SHAPE is fixed and the BODY is yours (the lane that owns src/server/todo-rename/).
//
// src/server/app.ts is generated and FIXED: it calls registerTodoRenameRoutes(app) once, after GET /api/health and before
// the built client. Register every /api route of this feature here (app.get, app.post, ...) and keep the code they
// call in this folder or in src/db. Never rename registerTodoRenameRoutes, never change its parameters, and never register
// these routes anywhere else: src/server/app.ts imports exactly this function from this file. A plugin the whole
// server needs (cookies, CORS) is registered here with fastify-plugin.
import type { FastifyInstance } from 'fastify';
import { todoRepository } from '../../db/todo-repository.js';
import { registerTodoRenameRoutesWith } from './rename-todo.js';

/** Every /api route of todo-rename, registered on the server: PATCH /api/todos/:id. */
export async function registerTodoRenameRoutes(app: FastifyInstance): Promise<void> {
  registerTodoRenameRoutesWith(app, { repository: todoRepository });
}

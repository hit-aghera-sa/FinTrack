// src/server/todo-list/routes.ts
//
// SEEDED by the engine. The SHAPE is fixed and the BODY is yours (the lane that owns src/server/todo-list/).
//
// src/server/app.ts is generated and FIXED: it calls registerTodoListRoutes(app) once, after GET /api/health and before
// the built client. Register every /api route of this feature here (app.get, app.post, ...) and keep the code they
// call in this folder or in src/db. Never rename registerTodoListRoutes, never change its parameters, and never register
// these routes anywhere else: src/server/app.ts imports exactly this function from this file. A plugin the whole
// server needs (cookies, CORS) is registered here with fastify-plugin.
import type { FastifyInstance } from 'fastify';

import { todoRepository } from '../../db/todo-repository.js';
import { registerTodoListRoutesWith } from './list-todos.js';

/** Every /api route of todo-list, registered on the server: GET /api/todos -> 200 Todo[] (oldest first). */
export async function registerTodoListRoutes(app: FastifyInstance): Promise<void> {
  await registerTodoListRoutesWith(app, { repository: todoRepository });
}

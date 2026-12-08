// src/server/todo-done/routes.ts
//
// SEEDED by the engine. The SHAPE is fixed and the BODY is yours (the lane that owns src/server/todo-done/).
//
// src/server/app.ts is generated and FIXED: it calls registerTodoDoneRoutes(app) once, after GET /api/health and before
// the built client. Register every /api route of this feature here (app.get, app.post, ...) and keep the code they
// call in this folder or in src/db. Never rename registerTodoDoneRoutes, never change its parameters, and never register
// these routes anywhere else: src/server/app.ts imports exactly this function from this file.
import type { FastifyInstance } from 'fastify';
import { todoRepository } from '../../db/todo-repository.js';
import { registerSetTodoDoneRoute } from './set-todo-done.js';

/** Every /api route of todo-done, registered on the server. */
export async function registerTodoDoneRoutes(app: FastifyInstance): Promise<void> {
  registerSetTodoDoneRoute(app, { repository: todoRepository });
}

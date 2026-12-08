// src/server/task-export/routes.ts
//
// SEEDED by the engine. The SHAPE is fixed and the BODY is yours (the lane that owns src/server/task-export/).
//
// src/server/app.ts is generated and FIXED: it calls registerTaskExportRoutes(app) once, after GET /api/health and before
// the built client. Register every /api route of this feature here (app.get, app.post, ...) and keep the code they
// call in this folder or in src/db. Never rename registerTaskExportRoutes, never change its parameters, and never register
// these routes anywhere else: src/server/app.ts imports exactly this function from this file. A plugin the whole
// server needs (cookies, CORS) is registered here with fastify-plugin.
import type { FastifyInstance } from 'fastify';

/** Every /api route of task-export, registered on the server. */
export async function registerTaskExportRoutes(app: FastifyInstance): Promise<void> {
  // Nothing is registered yet: until it is, every /api address of this feature answers 404.
  void app;
}

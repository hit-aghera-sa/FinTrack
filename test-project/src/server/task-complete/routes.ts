// src/server/task-complete/routes.ts
//
// SEEDED by the engine. The SHAPE is fixed and the BODY is yours (the lane that owns src/server/task-complete/).
//
// src/server/app.ts is generated and FIXED: it calls registerTaskCompleteRoutes(app) once, after GET /api/health and
// before the built client. Every /api route of this feature is registered here.
//
// PUT /api/tasks/:id/done { done: boolean }
//   200 TaskDto            the task with its new done state (title and position unchanged)
//   400 { error: string }  done missing, not a boolean, unknown fields, or a body that is not an object
//   404 { error: string }  no task has this id (or the id is not a task id)
//   500 { error: string }  the database failed; the cause is logged, never sent
import type { FastifyInstance } from 'fastify';
import { taskRepository } from '../../db/task-repository.js';
import { isTaskId, toTaskDto } from '../../models/task.js';
import type { Task } from '../../models/task.js';
import type { TaskRepository } from '../../models/task-repository.js';
import {
  DONE_REQUIRED_MESSAGE,
  SET_TASK_DONE_BODY_SCHEMA,
  TASK_DONE_FAILED_MESSAGE,
  TASK_DONE_ROUTE,
  TASK_NOT_FOUND_MESSAGE,
  parseDoneBody,
} from './contract.js';

export interface TaskCompleteRouteOptions {
  /** Where tasks are kept. Defaults to the PostgreSQL-backed taskRepository. */
  repository?: TaskRepository;
}

interface TaskDoneRoute {
  Params: { id: string };
  Body: unknown;
}

/** Every /api route of task-complete, registered on the server. */
export async function registerTaskCompleteRoutes(
  app: FastifyInstance,
  opts?: { repository?: TaskRepository },
): Promise<void> {
  const repository: TaskRepository = opts?.repository ?? taskRepository;

  app.put<TaskDoneRoute>(
    TASK_DONE_ROUTE,
    {
      schema: { body: SET_TASK_DONE_BODY_SCHEMA },
      // Validate exactly as the schema says, without the default type coercion ("true" is not a boolean).
      validatorCompiler: () => (data: unknown) => {
        const parsed = parseDoneBody(data);
        return parsed.ok ? true : { error: new Error(parsed.error) };
      },
      attachValidation: true,
    },
    async (request, reply) => {
      const parsed = parseDoneBody(request.body);
      if (request.validationError || !parsed.ok) {
        return reply.code(400).send({ error: parsed.ok ? DONE_REQUIRED_MESSAGE : parsed.error });
      }

      const { id } = request.params;
      if (!isTaskId(id)) {
        return reply.code(404).send({ error: TASK_NOT_FOUND_MESSAGE });
      }

      let task: Task | null;
      try {
        task = await repository.setDone(id, parsed.done);
      } catch (error: unknown) {
        request.log.error({ err: error }, 'Setting the done state of a task failed');
        return reply.code(500).send({ error: TASK_DONE_FAILED_MESSAGE });
      }

      if (task === null) {
        return reply.code(404).send({ error: TASK_NOT_FOUND_MESSAGE });
      }
      return reply.code(200).send(toTaskDto(task));
    },
  );
}

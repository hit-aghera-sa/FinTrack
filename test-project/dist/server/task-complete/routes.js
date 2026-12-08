import { taskRepository } from '../../db/task-repository.js';
import { isTaskId, toTaskDto } from '../../models/task.js';
import { DONE_REQUIRED_MESSAGE, SET_TASK_DONE_BODY_SCHEMA, TASK_DONE_FAILED_MESSAGE, TASK_DONE_ROUTE, TASK_NOT_FOUND_MESSAGE, parseDoneBody, } from './contract.js';
/** Every /api route of task-complete, registered on the server. */
export async function registerTaskCompleteRoutes(app, opts) {
    const repository = opts?.repository ?? taskRepository;
    app.put(TASK_DONE_ROUTE, {
        schema: { body: SET_TASK_DONE_BODY_SCHEMA },
        // Validate exactly as the schema says, without the default type coercion ("true" is not a boolean).
        validatorCompiler: () => (data) => {
            const parsed = parseDoneBody(data);
            return parsed.ok ? true : { error: new Error(parsed.error) };
        },
        attachValidation: true,
    }, async (request, reply) => {
        const parsed = parseDoneBody(request.body);
        if (request.validationError || !parsed.ok) {
            return reply.code(400).send({ error: parsed.ok ? DONE_REQUIRED_MESSAGE : parsed.error });
        }
        const { id } = request.params;
        if (!isTaskId(id)) {
            return reply.code(404).send({ error: TASK_NOT_FOUND_MESSAGE });
        }
        let task;
        try {
            task = await repository.setDone(id, parsed.done);
        }
        catch (error) {
            request.log.error({ err: error }, 'Setting the done state of a task failed');
            return reply.code(500).send({ error: TASK_DONE_FAILED_MESSAGE });
        }
        if (task === null) {
            return reply.code(404).send({ error: TASK_NOT_FOUND_MESSAGE });
        }
        return reply.code(200).send(toTaskDto(task));
    });
}

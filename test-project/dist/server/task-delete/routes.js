import { taskRepository } from '../../db/task-repository.js';
import { isTaskId } from '../../models/task.js';
/** The address of this feature's only route. */
export const TASK_DELETE_ROUTE = '/api/tasks/:id';
/** Body of the 404 answer when no task has the requested id. */
export const TASK_NOT_FOUND_MESSAGE = 'Task not found';
/** Body of the 500 answer when the database fails: generic, never a stack trace. */
export const TASK_DELETE_FAILED_MESSAGE = 'Something went wrong. Please try again.';
const paramsSchema = {
    type: 'object',
    required: ['id'],
    additionalProperties: false,
    properties: {
        id: { type: 'string', minLength: 1, maxLength: 100 },
    },
};
const errorBodySchema = {
    type: 'object',
    required: ['error'],
    properties: {
        error: { type: 'string' },
    },
};
/** Parses a JSON body, accepting an empty one (a DELETE usually carries none). */
async function parseOptionalJson(_request, body) {
    const text = typeof body === 'string' ? body : body.toString('utf8');
    if (text.trim() === '') {
        return undefined;
    }
    try {
        return JSON.parse(text);
    }
    catch (_error) {
        throw Object.assign(new Error('Request body is not valid JSON.'), { statusCode: 400 });
    }
}
/** Every /api route of task-delete, registered on the server. */
export async function registerTaskDeleteRoutes(app, opts) {
    const repository = opts?.repository ?? taskRepository;
    await app.register(async (scope) => {
        // Encapsulated: only this scope's routes accept an empty JSON body.
        scope.removeContentTypeParser('application/json');
        scope.addContentTypeParser('application/json', { parseAs: 'string' }, parseOptionalJson);
        scope.delete(TASK_DELETE_ROUTE, {
            schema: {
                params: paramsSchema,
                response: {
                    404: errorBodySchema,
                    500: errorBodySchema,
                },
            },
        }, async (request, reply) => {
            const { id } = request.params;
            if (!isTaskId(id)) {
                return reply.code(404).send({ error: TASK_NOT_FOUND_MESSAGE });
            }
            let removed;
            try {
                removed = await repository.delete(id);
            }
            catch (error) {
                request.log.error({ err: error }, 'Deleting a task failed');
                return reply.code(500).send({ error: TASK_DELETE_FAILED_MESSAGE });
            }
            if (!removed) {
                return reply.code(404).send({ error: TASK_NOT_FOUND_MESSAGE });
            }
            return reply.code(204).send();
        });
    });
}

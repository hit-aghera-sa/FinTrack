import { taskRepository } from '../../db/task-repository.js';
import { toTaskDto } from '../../models/task.js';
/** The address of the task list. */
export const TASKS_LIST_PATH = '/api/tasks';
/** The message a failed load answers with (the client shows its own wording). */
export const LIST_TASKS_FAILED_MESSAGE = "Couldn't load your tasks.";
const taskDtoSchema = {
    type: 'object',
    required: ['id', 'title', 'done', 'createdAt'],
    properties: {
        id: { type: 'string' },
        title: { type: 'string' },
        done: { type: 'boolean' },
        createdAt: { type: 'string' },
        updatedAt: { type: 'string' },
    },
};
const listTasksSchema = {
    response: {
        200: { type: 'array', items: taskDtoSchema },
        500: {
            type: 'object',
            required: ['error'],
            properties: { error: { type: 'string' } },
        },
    },
};
/** Oldest first: by createdAt, then by id so tasks created in the same instant keep a stable order. */
export function compareByCreation(a, b) {
    const byTime = a.createdAt.getTime() - b.createdAt.getTime();
    if (byTime !== 0) {
        return byTime;
    }
    if (a.id < b.id) {
        return -1;
    }
    if (a.id > b.id) {
        return 1;
    }
    return 0;
}
/** Every task as the API sends it, oldest first. */
export async function listTaskDtos(repository) {
    const tasks = await repository.listAll();
    return [...tasks].sort(compareByCreation).map((task) => toTaskDto(task));
}
function messageOf(error) {
    return error instanceof Error ? error.message : String(error);
}
/** Every /api route of task-list, registered on the server. */
export async function registerTaskListRoutes(app, opts) {
    const repository = opts?.repository ?? taskRepository;
    app.get(TASKS_LIST_PATH, { schema: listTasksSchema }, async (request, reply) => {
        try {
            const tasks = await listTaskDtos(repository);
            return reply.code(200).send(tasks);
        }
        catch (error) {
            request.log.error({ err: error }, `Listing tasks failed: ${messageOf(error)}`);
            const body = { error: LIST_TASKS_FAILED_MESSAGE };
            return reply.code(500).send(body);
        }
    });
}

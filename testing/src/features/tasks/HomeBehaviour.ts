// src/features/tasks/HomeBehaviour.ts
//
// THE BEHAVIOUR OF / — the one file for this screen that is YOURS. The look (HomeScreen.tsx),
// its container (HomePage.tsx) and the screen kit are generated and FIXED.
//
//   load()   the real todos from GET /api/todos, newest first, as `list1` rows, and the remaining-count line.
//   act()    'add-task'     "Add task" (values['new-task'])   -> POST /api/todos, then reload
//            'edit-task'    a row's "Edit"                    -> edit dialog, PATCH /api/todos/:id, then reload
//            'delete-task'  a row's "Delete"                  -> "Delete this task?", DELETE /api/todos/:id, then reload
//            'mark-done'    a row's checkbox (input.value)    -> PATCH /api/todos/:id/done, then reload
// Nothing is shown as saved before the API confirms it: every change answers { reload: true } once it is written.
import type { ScreenActInput, ScreenActResult, ScreenBehaviour } from '../../screen-kit.js';
import type { HomeScreenList1Item, HomeScreenProps } from './HomeScreen.js';
import type { Todo } from '../../models/todo.js';
import { validateTodoTitle } from '../../models/todo-validation.js';
import { todosClient, type TodosClient } from './api/todos-client.js';
import {
  changeFailedMessage,
  countRemaining,
  isNotFound,
  isValidationFailure,
  LOAD_FAILED_MESSAGE,
  NOT_SAVED_MESSAGE,
  orderNewestFirst,
  remainingLabel,
  type TaskRef,
} from './my-tasks-model.js';
import { openDeleteDialog, openEditDialog } from './task-dialog.js';
import { clearNewTaskField, ensureEnterSubmitsNewTask, focusNewTaskWhenReady } from './task-dom.js';

/** What / shows. Every key is optional: one left out shows what the client approved. */
export type HomeData = Pick<HomeScreenProps, 'text' | 'list1'>;

/** The controls on / that do something, by the action name each carries. */
export const HOME_ACTIONS = {
  add: 'add-task',
  edit: 'edit-task',
  remove: 'delete-task',
  toggle: 'mark-done',
} as const;

/** Every control and form on / that does something, by name. */
export type HomeAction = (typeof HOME_ACTIONS)[keyof typeof HOME_ACTIONS];

/** The add form's text field. */
export const NEW_TASK_FIELD = 'new-task';

/** The page heading on /. */
export const HOME_HEADING = 'My To-Do List';

/** The add form's button. */
export const ADD_TASK_BUTTON_LABEL = 'Please Add a task';

export interface HomeBehaviourDeps {
  readonly client: TodosClient;
  /** Ask for a task's new wording: the checked, trimmed title, or null when cancelled. */
  readonly askNewTitle: (task: TaskRef) => Promise<string | null>;
  /** Ask whether to delete a task. */
  readonly confirmDelete: (task: TaskRef) => Promise<boolean>;
  /** After a task was added: clear the field and keep focus in it. */
  readonly afterAdd: () => void;
  /** Each time the screen loads. */
  readonly onLoad: () => void;
}

/** One todo as a row of the approved list (shape 1 is the crossed-out, done row). */
export function todoToRow(todo: Todo): HomeScreenList1Item {
  const base = {
    rowId: todo.id,
    inputAriaLabel: `Mark done: ${todo.title}`,
    title: todo.title,
    btnVwAction: HOME_ACTIONS.edit,
    btnAriaLabel: `Edit ${todo.title}`,
    btnVwAction2: HOME_ACTIONS.remove,
    btnAriaLabel2: `Delete ${todo.title}`,
  };
  return todo.done ? { v: 1, ...base } : { v: 0, ...base };
}

/** What / shows for these todos: newest first, with the remaining-count line. */
export function homeDataOf(todos: readonly Todo[]): HomeData {
  const ordered = orderNewestFirst(todos);
  return {
    text: {
      h1: HOME_HEADING,
      addTaskButton: ADD_TASK_BUTTON_LABEL,
      count: remainingLabel(countRemaining(ordered)),
    },
    list1: ordered.map((todo: Todo) => todoToRow(todo)),
  };
}

function taskOf(input: ScreenActInput): TaskRef | null {
  const row = input.row;
  if (row === undefined) return null;
  const id = row.rowId;
  const title = row.title;
  if (typeof id !== 'string' || id === '' || typeof title !== 'string') return null;
  return { id, title };
}

function failure(error: unknown): ScreenActResult {
  const message = changeFailedMessage(error);
  return isNotFound(error) ? { error: message, reload: true } : { error: message };
}

async function addTask(deps: HomeBehaviourDeps, input: ScreenActInput): Promise<ScreenActResult> {
  const raw = input.values?.[NEW_TASK_FIELD];
  const check = validateTodoTitle(typeof raw === 'string' ? raw : '');
  if (!check.ok) return { fieldErrors: { [NEW_TASK_FIELD]: check.message } };
  try {
    await deps.client.create({ title: check.title });
  } catch (error: unknown) {
    if (isValidationFailure(error)) return { fieldErrors: { [NEW_TASK_FIELD]: changeFailedMessage(error) } };
    return { error: changeFailedMessage(error) };
  }
  deps.afterAdd();
  return { reload: true };
}

async function editTask(deps: HomeBehaviourDeps, input: ScreenActInput): Promise<ScreenActResult | void> {
  const task = taskOf(input);
  if (task === null) return { error: NOT_SAVED_MESSAGE, reload: true };
  const next = await deps.askNewTitle(task);
  if (next === null || next === task.title) return undefined;
  try {
    await deps.client.rename(task.id, { title: next });
  } catch (error: unknown) {
    return failure(error);
  }
  return { reload: true };
}

async function deleteTask(deps: HomeBehaviourDeps, input: ScreenActInput): Promise<ScreenActResult | void> {
  const task = taskOf(input);
  if (task === null) return { error: NOT_SAVED_MESSAGE, reload: true };
  const confirmed = await deps.confirmDelete(task);
  if (!confirmed) return undefined;
  try {
    await deps.client.remove(task.id);
  } catch (error: unknown) {
    return failure(error);
  }
  return { reload: true };
}

async function toggleTask(deps: HomeBehaviourDeps, input: ScreenActInput): Promise<ScreenActResult> {
  const task = taskOf(input);
  if (task === null) return { error: NOT_SAVED_MESSAGE, reload: true };
  const done = typeof input.value === 'boolean' ? input.value : input.row?.v !== 1;
  try {
    await deps.client.setDone(task.id, { done });
  } catch (error: unknown) {
    // The checkbox already moved on screen: load again so it shows what is stored.
    return { error: changeFailedMessage(error), reload: true };
  }
  return { reload: true };
}

/** The behaviour of /, over the given API client and dialogs. */
export function createHomeBehaviour(deps: HomeBehaviourDeps): ScreenBehaviour<HomeData, HomeAction> {
  return {
    async load(): Promise<HomeData> {
      deps.onLoad();
      let todos: Todo[];
      try {
        todos = await deps.client.list();
      } catch {
        throw new Error(LOAD_FAILED_MESSAGE);
      }
      return homeDataOf(todos);
    },
    async act(action: HomeAction, input: ScreenActInput): Promise<ScreenActResult | void> {
      switch (action) {
        case HOME_ACTIONS.add:
          return addTask(deps, input);
        case HOME_ACTIONS.edit:
          return editTask(deps, input);
        case HOME_ACTIONS.remove:
          return deleteTask(deps, input);
        case HOME_ACTIONS.toggle:
          return toggleTask(deps, input);
        default:
          return undefined;
      }
    },
  };
}

const behaviour: ScreenBehaviour<HomeData, HomeAction> = createHomeBehaviour({
  client: todosClient,
  askNewTitle: openEditDialog,
  confirmDelete: openDeleteDialog,
  afterAdd: (): void => {
    clearNewTaskField();
    focusNewTaskWhenReady();
  },
  onLoad: ensureEnterSubmitsNewTask,
});

export default behaviour;

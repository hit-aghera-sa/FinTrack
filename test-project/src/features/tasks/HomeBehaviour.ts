// src/features/tasks/HomeBehaviour.ts
//
// THE BEHAVIOUR OF / — the one file for this screen that is YOURS. The look (HomeScreen.tsx),
// its container (HomePage.tsx) and the screen kit are generated and FIXED.
//
//   load(ctx)   loads every task (oldest first) and returns the counter, the total and the rows (list1).
//   act(action, input, ctx)
//     'add-task'  "Add task" sends input.values = { new-task:text }
//     'edit'      "Edit" on a row: edits the row's title in a dialog (input.row is the row's record)
//     'delete'    "Delete" on a row: asks "Delete this task?" and deletes on confirm
//
// Ticking a task off is saved by the task list view (task-list-view.ts): the approved checkbox has no action of its own.
import type { ScreenActInput, ScreenActResult, ScreenBehaviour, ScreenContext } from '../../screen-kit.js';
import { parseTaskTitle } from '../../models/task.js';
import type { TaskDto } from '../../models/task.js';
import type { HomeScreenList1Item, HomeScreenProps, HomeScreenText } from './HomeScreen.js';
import {
  openDeleteDialog,
  openEditTitleDialog,
  type EditOutcome,
  type EditTitleRequest,
  type EditTitleResult,
} from './task-dialogs.js';
import { createTaskListView, findTaskRow, type TaskListView } from './task-list-view.js';
import {
  DELETE_FAILED_MESSAGE,
  LOAD_FAILED_MESSAGE,
  SAVE_FAILED_MESSAGE,
  TASK_GONE_MESSAGE,
  remainingText,
  totalText,
} from './task-messages.js';
import { isNotFound, tasksClient, type TasksClient } from './tasks-client.js';

/** What / shows. Every key is optional: one left out shows what the client approved. */
export type HomeData = Pick<HomeScreenProps, 'text' | 'list1'>;
/** Every control and form on / that does something, by name. */
export type HomeAction = 'add-task' | 'edit' | 'delete';

/** The name of the New task input. */
export const NEW_TASK_FIELD = 'new-task';

export interface HomeBehaviour extends ScreenBehaviour<HomeData, HomeAction> {
  load(ctx: ScreenContext): Promise<HomeData>;
  act(action: HomeAction, input: ScreenActInput, ctx: ScreenContext): Promise<ScreenActResult>;
}

/** What the behaviour works with; each has a working default. */
export interface HomeBehaviourDeps {
  client?: TasksClient;
  view?: TaskListView;
  editTitle?: (request: EditTitleRequest) => Promise<EditTitleResult>;
  confirmDelete?: (title: string) => Promise<boolean>;
}

interface RowTask {
  id: string;
  title: string;
  rowIndex: number;
}

/** One row of the list: the done shape (struck through, ticked) or the open one. */
export function rowForTask(task: TaskDto): HomeScreenList1Item {
  const row = task.done
    ? { v: 0 as const, title: task.title, id: task.id }
    : { v: 1 as const, title: task.title, id: task.id };
  return row;
}

/** What / shows for these tasks. The approved sample rows get no words (the view hides them). */
export function homeDataFor(tasks: readonly TaskDto[]): HomeData {
  const remaining = tasks.filter((task: TaskDto) => !task.done).length;
  const text: HomeScreenText = {
    countSpan: remainingText(remaining),
    badge: totalText(tasks.length),
    title: '',
    title2: '',
    title3: '',
  };
  return { text, list1: tasks.map((task: TaskDto) => rowForTask(task)) };
}

function rowTaskOf(input: ScreenActInput): RowTask | null {
  const row = input.row;
  if (row === undefined) {
    return null;
  }
  const id = row.id;
  const title = row.title;
  if (typeof id !== 'string' || typeof title !== 'string') {
    return null;
  }
  return { id, title, rowIndex: input.rowIndex ?? -1 };
}

export function createHomeBehaviour(deps: HomeBehaviourDeps = {}): HomeBehaviour {
  const client: TasksClient = deps.client ?? tasksClient;
  const view: TaskListView = deps.view ?? createTaskListView(client);
  const editTitle = deps.editTitle ?? openEditTitleDialog;
  const confirmDelete = deps.confirmDelete ?? openDeleteDialog;

  async function addTask(input: ScreenActInput): Promise<ScreenActResult> {
    const raw = input.values?.[NEW_TASK_FIELD];
    const parsed = parseTaskTitle(typeof raw === 'string' ? raw : '');
    if (!parsed.ok) {
      return { fieldErrors: { [NEW_TASK_FIELD]: parsed.error } };
    }
    try {
      await client.create(parsed.title);
    } catch {
      return { fieldErrors: { [NEW_TASK_FIELD]: SAVE_FAILED_MESSAGE } };
    }
    view.focusNewTaskAfterRender();
    return { reload: true };
  }

  async function editTask(input: ScreenActInput): Promise<ScreenActResult> {
    const task = rowTaskOf(input);
    if (task === null) {
      return { notice: TASK_GONE_MESSAGE, reload: true };
    }
    const result = await editTitle({
      current: task.title,
      host: findTaskRow(task.rowIndex),
      save: async (title: string): Promise<EditOutcome> => {
        const parsed = parseTaskTitle(title);
        if (!parsed.ok) {
          return { kind: 'error', message: parsed.error };
        }
        try {
          await client.updateTitle(task.id, parsed.title);
          return { kind: 'saved' };
        } catch (error: unknown) {
          return isNotFound(error) ? { kind: 'gone' } : { kind: 'error', message: SAVE_FAILED_MESSAGE };
        }
      },
    });
    if (result === 'saved') {
      return { reload: true };
    }
    if (result === 'gone') {
      return { notice: TASK_GONE_MESSAGE, reload: true };
    }
    return {};
  }

  async function deleteTask(input: ScreenActInput): Promise<ScreenActResult> {
    const task = rowTaskOf(input);
    if (task === null) {
      return { notice: TASK_GONE_MESSAGE, reload: true };
    }
    const confirmed = await confirmDelete(task.title);
    if (!confirmed) {
      view.focusDeleteButton(task.rowIndex);
      return {};
    }
    try {
      await client.remove(task.id);
    } catch (error: unknown) {
      if (isNotFound(error)) {
        return { notice: TASK_GONE_MESSAGE, reload: true };
      }
      return { error: DELETE_FAILED_MESSAGE };
    }
    return { reload: true };
  }

  return {
    async load(): Promise<HomeData> {
      let tasks: TaskDto[];
      try {
        tasks = await client.list();
      } catch {
        throw new Error(LOAD_FAILED_MESSAGE);
      }
      view.present(tasks);
      return homeDataFor(tasks);
    },

    async act(action: HomeAction, input: ScreenActInput): Promise<ScreenActResult> {
      switch (action) {
        case 'add-task':
          return addTask(input);
        case 'edit':
          return editTask(input);
        case 'delete':
          return deleteTask(input);
      }
    },
  };
}

const behaviour: HomeBehaviour = createHomeBehaviour();

export default behaviour;

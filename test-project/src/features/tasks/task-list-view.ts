// src/features/tasks/task-list-view.ts
//
// Keeps the approved My Tasks markup true to the real list. The fixed screen always draws three sample rows, gives each
// row a fixed done state and accessible name, and its checkboxes carry no action of their own. After every render
// this view hides the sample rows (the approved `.hidden` class), gives each real row its done state, its checkbox name
// and its id, keeps the counter right and shows the approved empty message. It also saves a tick or an untick through
// the API (SoW 3.7, 3.8): the row's controls are disabled while the request is in flight, and the row changes only
// once the server has confirmed it.
import type { TaskDto } from '../../models/task.js';
import {
  TASK_GONE_MESSAGE,
  UPDATE_FAILED_MESSAGE,
  markDoneLabel,
  remainingText,
  totalText,
} from './task-messages.js';
import { isNotFound, type TasksClient } from './tasks-client.js';

/** The approved My Tasks screen in the page. */
export const SCREEN_SELECTOR = 'section[data-screen="/"]';

const ROW_ERROR_ATTR = 'data-vw-task-error';
const MESSAGE_ATTR = 'data-vw-task-message';
const PENDING_ATTR = 'data-vw-task-pending';

export interface TaskListView {
  /** The tasks the next render shows, in list order (list1's rows). */
  present(tasks: readonly TaskDto[]): void;
  /** Put focus back in the New task input once the list has been drawn again. */
  focusNewTaskAfterRender(): void;
  /** Put focus on a row's Delete button (after the delete dialog was cancelled). */
  focusDeleteButton(rowIndex: number): void;
}

function setText(node: Element | null, text: string): void {
  if (node !== null && node.textContent !== text) {
    node.textContent = text;
  }
}

function setHidden(node: Element, hidden: boolean): void {
  if (node.classList.contains('hidden') !== hidden) {
    node.classList.toggle('hidden', hidden);
  }
}

function setAttr(node: Element, name: string, value: string): void {
  if (node.getAttribute(name) !== value) {
    node.setAttribute(name, value);
  }
}

function setRowBusy(row: Element, busy: boolean): void {
  for (const control of Array.from(row.querySelectorAll('input, button'))) {
    if (!(control instanceof HTMLInputElement || control instanceof HTMLButtonElement)) {
      continue;
    }
    if (busy && !control.disabled) {
      control.disabled = true;
      control.setAttribute(PENDING_ATTR, '');
    } else if (!busy && control.hasAttribute(PENDING_ATTR)) {
      control.disabled = false;
      control.removeAttribute(PENDING_ATTR);
    }
  }
}

function clearRowError(row: Element): void {
  for (const note of Array.from(row.querySelectorAll(`[${ROW_ERROR_ATTR}]`))) {
    note.remove();
  }
}

function showRowError(row: Element, text: string): void {
  clearRowError(row);
  const note = document.createElement('p');
  note.className = 'vw-field-error';
  note.setAttribute(ROW_ERROR_ATTR, '');
  note.setAttribute('role', 'alert');
  note.textContent = text;
  row.appendChild(note);
}

function removeMessages(): void {
  for (const note of Array.from(document.querySelectorAll(`[${MESSAGE_ATTR}]`))) {
    note.remove();
  }
}

function showScreenMessage(screen: Element, text: string): void {
  removeMessages();
  const note = document.createElement('p');
  note.className = 'vw-alert';
  note.setAttribute(MESSAGE_ATTR, '');
  note.setAttribute('role', 'status');
  note.textContent = text;
  const anchor = screen.querySelector('.count');
  if (anchor !== null && anchor.parentElement === screen) {
    screen.insertBefore(note, anchor);
  } else {
    screen.prepend(note);
  }
}

/** The visible row element of the My Tasks list at this index, or null. */
export function findTaskRow(rowIndex: number): HTMLElement | null {
  if (typeof document === 'undefined' || rowIndex < 0) {
    return null;
  }
  for (const screen of Array.from(document.querySelectorAll<HTMLElement>(SCREEN_SELECTOR))) {
    if (screen.closest('.vw-loading') !== null) {
      continue;
    }
    const row = screen.querySelector<HTMLElement>(`li[data-vw-row="${rowIndex}"]`);
    if (row !== null && !row.classList.contains('hidden')) {
      return row;
    }
  }
  return null;
}

export function createTaskListView(client: TasksClient): TaskListView {
  let tasks: TaskDto[] = [];
  const gone = new Set<string>();
  const pending = new Set<string>();
  let wantsNewTaskFocus = false;
  let installed = false;

  function screens(): HTMLElement[] {
    return Array.from(document.querySelectorAll<HTMLElement>(SCREEN_SELECTOR)).filter(
      (screen: HTMLElement) => screen.closest('.vw-loading') === null,
    );
  }

  function taskForRow(row: Element): TaskDto | null {
    const raw = row.getAttribute('data-vw-row');
    if (raw === null) {
      return null;
    }
    const task = tasks[Number(raw)];
    if (task === undefined || gone.has(task.id)) {
      return null;
    }
    return task;
  }

  function sync(): void {
    const shown = tasks.filter((task: TaskDto) => !gone.has(task.id));
    const remaining = shown.filter((task: TaskDto) => !task.done).length;
    const all = screens();
    for (const screen of all) {
      const list = screen.querySelector('#task-list');
      if (list !== null) {
        for (const row of Array.from(list.children)) {
          const task = taskForRow(row);
          if (task === null) {
            setHidden(row, true);
            continue;
          }
          setHidden(row, false);
          if (row.classList.contains('done') !== task.done) {
            row.classList.toggle('done', task.done);
          }
          setAttr(row, 'data-id', task.id);
          const box = row.querySelector('input[type="checkbox"]');
          if (box instanceof HTMLInputElement) {
            if (!pending.has(task.id) && box.checked !== task.done) {
              box.checked = task.done;
            }
            setAttr(box, 'aria-label', markDoneLabel(task.title));
          }
        }
      }
      setText(screen.querySelector('#counter'), remainingText(remaining));
      setText(screen.querySelector('#total-badge'), totalText(shown.length));
      const empty = screen.querySelector('#empty');
      if (empty !== null) {
        setHidden(empty, shown.length > 0);
      }
    }
    if (wantsNewTaskFocus) {
      for (const screen of all) {
        const input = screen.querySelector('#new-task');
        if (input instanceof HTMLInputElement) {
          input.focus();
          wantsNewTaskFocus = false;
          break;
        }
      }
    }
  }

  async function toggle(box: HTMLInputElement, row: HTMLLIElement, screen: HTMLElement): Promise<void> {
    const task = taskForRow(row);
    const wanted = box.checked;
    if (task === null || pending.has(task.id)) {
      box.checked = task === null ? !wanted : task.done;
      return;
    }
    clearRowError(row);
    const hadFocus = document.activeElement === box;
    pending.add(task.id);
    setRowBusy(row, true);
    try {
      const saved = await client.setDone(task.id, wanted);
      tasks = tasks.map((item: TaskDto) => (item.id === saved.id ? saved : item));
    } catch (error: unknown) {
      if (isNotFound(error)) {
        gone.add(task.id);
        showScreenMessage(screen, TASK_GONE_MESSAGE);
      } else {
        box.checked = task.done;
        showRowError(row, UPDATE_FAILED_MESSAGE);
      }
    } finally {
      pending.delete(task.id);
      setRowBusy(row, false);
    }
    sync();
    if (hadFocus && box.isConnected && !row.classList.contains('hidden')) {
      box.focus();
    }
  }

  function onChange(event: Event): void {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || target.type !== 'checkbox' || target.getAttribute('data-act') !== 'toggle') {
      return;
    }
    const row = target.closest('li');
    const screen = target.closest(SCREEN_SELECTOR);
    if (!(row instanceof HTMLLIElement) || !(screen instanceof HTMLElement) || screen.closest('.vw-loading') !== null) {
      return;
    }
    void toggle(target, row, screen);
  }

  /** Enter in the New task input adds the task, as the approved screen does (same path as "Add task"). */
  function onKeyDown(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || event.isComposing || event.defaultPrevented) {
      return;
    }
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || target.id !== 'new-task') {
      return;
    }
    const screen = target.closest(SCREEN_SELECTOR);
    if (!(screen instanceof HTMLElement) || screen.closest('.vw-loading') !== null) {
      return;
    }
    const button = screen.querySelector('[data-vw-action="add-task"]');
    if (!(button instanceof HTMLButtonElement) || button.disabled) {
      return;
    }
    event.preventDefault();
    button.click();
  }

  function install(): void {
    if (installed || typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
      return;
    }
    installed = true;
    const observer = new MutationObserver(() => sync());
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    document.addEventListener('change', onChange);
    document.addEventListener('keydown', onKeyDown);
  }

  return {
    present(next: readonly TaskDto[]): void {
      tasks = [...next];
      gone.clear();
      if (typeof document === 'undefined') {
        return;
      }
      removeMessages();
      install();
    },

    focusNewTaskAfterRender(): void {
      wantsNewTaskFocus = true;
    },

    focusDeleteButton(rowIndex: number): void {
      if (typeof window === 'undefined') {
        return;
      }
      window.setTimeout(() => {
        for (const screen of screens()) {
          const button = screen.querySelector(`li[data-vw-row="${rowIndex}"] [data-act="delete"]`);
          if (button instanceof HTMLElement) {
            button.focus();
            return;
          }
        }
      }, 0);
    },
  };
}

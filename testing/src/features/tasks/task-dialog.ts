// src/features/tasks/task-dialog.ts
//
// The two dialogs of the My Tasks screen: changing a task's wording and confirming a delete. Built with the approved
// stylesheet's own classes (card, field, btn, btn-primary, vw-field-error) and no colours of their own. Focus stays
// inside while one is open, Escape cancels, and focus goes back to the task's button when it closes.
import { validateTodoTitle } from '../../models/todo-validation.js';
import type { TaskRef } from './my-tasks-model.js';
import { liveNewTaskInput, rowControl } from './task-dom.js';

export const EDIT_DIALOG_HEADING = 'Edit task';
export const EDIT_FIELD_LABEL = 'Task title';
export const DELETE_DIALOG_HEADING = 'Delete this task?';
export const DIALOG_TEST_ID = 'task-dialog';
export const EDIT_ERROR_TEST_ID = 'edit-task-error';

let dialogSerial = 0;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className !== undefined) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function actionButton(label: string, className: string): HTMLButtonElement {
  const button = el('button', className, label);
  button.type = 'button';
  return button;
}

function actionRow(buttons: readonly HTMLButtonElement[]): HTMLDivElement {
  const row = el('div');
  row.style.display = 'flex';
  row.style.flexWrap = 'wrap';
  row.style.justifyContent = 'flex-end';
  row.style.gap = '0.5rem';
  row.style.marginTop = '1rem';
  row.append(...buttons);
  return row;
}

function focusableIn(root: HTMLElement): HTMLElement[] {
  return Array.from(
    root.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'),
  );
}

interface DialogSpec {
  readonly heading: string;
  readonly content: readonly HTMLElement[];
  readonly initialFocus: HTMLElement;
  readonly onEscape: () => void;
  readonly returnFocus: () => HTMLElement | null;
}

/** Open a modal dialog; the returned function closes it and returns focus. */
function showDialog(spec: DialogSpec): () => void {
  dialogSerial += 1;
  const headingId = `task-dialog-heading-${dialogSerial}`;
  const dialog = document.createElement('dialog');
  dialog.className = 'card';
  dialog.setAttribute('aria-labelledby', headingId);
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('data-testid', DIALOG_TEST_ID);
  dialog.style.margin = 'auto';
  dialog.style.width = '100%';
  dialog.style.maxWidth = 'min(32rem, calc(100vw - 2rem))';
  const heading = el('h2', undefined, spec.heading);
  heading.id = headingId;
  dialog.append(heading, ...spec.content);

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      spec.onEscape();
      return;
    }
    if (event.key !== 'Tab') return;
    const items = focusableIn(dialog);
    if (items.length === 0) {
      event.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    const inside = active !== null && dialog.contains(active);
    if (event.shiftKey && (active === first || !inside)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !inside)) {
      event.preventDefault();
      first.focus();
    }
  };
  const onCancel = (event: Event): void => {
    event.preventDefault();
    spec.onEscape();
  };
  dialog.addEventListener('keydown', onKeyDown);
  dialog.addEventListener('cancel', onCancel);
  document.body.appendChild(dialog);
  if (typeof dialog.showModal === 'function') {
    try {
      dialog.showModal();
    } catch {
      dialog.setAttribute('open', '');
    }
  } else {
    dialog.setAttribute('open', '');
  }
  spec.initialFocus.focus();

  let closed = false;
  return (): void => {
    if (closed) return;
    closed = true;
    dialog.removeEventListener('keydown', onKeyDown);
    dialog.removeEventListener('cancel', onCancel);
    if (typeof dialog.close === 'function' && dialog.hasAttribute('open')) {
      try {
        dialog.close();
      } catch {
        // Not every DOM implements close(); removing the element below closes it anyway.
      }
    }
    dialog.remove();
    window.setTimeout((): void => {
      const target = spec.returnFocus();
      if (target !== null) target.focus();
    }, 0);
  };
}

/** Ask for a task's new wording. Resolves the checked, trimmed title, or null when cancelled. */
export function openEditDialog(task: TaskRef): Promise<string | null> {
  return new Promise<string | null>((resolve: (value: string | null) => void): void => {
    if (typeof document === 'undefined') {
      resolve(null);
      return;
    }
    const serial = dialogSerial + 1;
    const input = el('input');
    input.type = 'text';
    input.id = `task-edit-input-${serial}`;
    input.name = 'edit-title';
    input.autocomplete = 'off';
    input.value = task.title;
    const label = el('label', undefined, EDIT_FIELD_LABEL);
    label.htmlFor = input.id;
    const error = el('p', 'vw-field-error');
    error.id = `task-edit-error-${serial}`;
    error.setAttribute('role', 'alert');
    error.setAttribute('data-testid', EDIT_ERROR_TEST_ID);
    error.hidden = true;
    const field = el('div', 'field');
    field.append(label, input, error);
    const save = actionButton('Save', 'btn btn-primary');
    const cancel = actionButton('Cancel', 'btn');

    let settled = false;
    let close: () => void = (): void => undefined;
    const finish = (value: string | null): void => {
      if (settled) return;
      settled = true;
      close();
      resolve(value);
    };
    const trySave = (): void => {
      const check = validateTodoTitle(input.value);
      if (!check.ok) {
        error.textContent = check.message;
        error.hidden = false;
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-describedby', error.id);
        input.focus();
        return;
      }
      finish(check.title);
    };
    save.addEventListener('click', trySave);
    cancel.addEventListener('click', (): void => finish(null));
    input.addEventListener('keydown', (event: KeyboardEvent): void => {
      if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault();
        trySave();
      }
    });

    close = showDialog({
      heading: EDIT_DIALOG_HEADING,
      content: [field, actionRow([save, cancel])],
      initialFocus: input,
      onEscape: (): void => finish(null),
      returnFocus: (): HTMLElement | null => rowControl(task.id, 'edit'),
    });
    input.select();
  });
}

/** Ask whether to delete a task. Resolves true only when "Delete" is pressed. */
export function openDeleteDialog(task: TaskRef): Promise<boolean> {
  return new Promise<boolean>((resolve: (value: boolean) => void): void => {
    if (typeof document === 'undefined') {
      resolve(false);
      return;
    }
    const title = el('p', undefined, task.title);
    title.style.overflowWrap = 'anywhere';
    const confirm = actionButton('Delete', 'btn btn-primary');
    const cancel = actionButton('Cancel', 'btn');

    let settled = false;
    let close: () => void = (): void => undefined;
    const finish = (value: boolean): void => {
      if (settled) return;
      settled = true;
      close();
      resolve(value);
    };
    confirm.addEventListener('click', (): void => finish(true));
    cancel.addEventListener('click', (): void => finish(false));

    close = showDialog({
      heading: DELETE_DIALOG_HEADING,
      content: [title, actionRow([confirm, cancel])],
      initialFocus: cancel,
      onEscape: (): void => finish(false),
      returnFocus: (): HTMLElement | null => rowControl(task.id, 'delete') ?? liveNewTaskInput(),
    });
  });
}

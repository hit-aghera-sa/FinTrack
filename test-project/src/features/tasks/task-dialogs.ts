// src/features/tasks/task-dialogs.ts
//
// The in-app dialogs of the My Tasks screen: the delete confirmation (SoW 3.6, D7) and the title editor. They are
// modal <dialog> elements outside the React tree, drawn only with the approved classes (card, input, btn), that trap
// focus while open and close on Escape.
import { TASK_TITLE_MAX_LENGTH } from '../../models/task.js';
import { SAVE_FAILED_MESSAGE } from './task-messages.js';

/** What saving an edited title came to. */
export type EditOutcome = { kind: 'saved' } | { kind: 'gone' } | { kind: 'error'; message: string };

/** What the title editor needs: the current title and how to save a new one. */
export interface EditTitleRequest {
  readonly current: string;
  /** The row being edited: the editor is placed inside it, so its Save sits with the row it changes. */
  readonly host?: Element | null;
  save(title: string): Promise<EditOutcome>;
}

/** How the title editor closed. */
export type EditTitleResult = 'saved' | 'gone' | 'cancelled';

const DIALOG_ATTR = 'data-vw-task-dialog';
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

let nextId = 0;

function uniqueId(prefix: string): string {
  nextId += 1;
  return `${prefix}-${nextId}`;
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className !== undefined) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function actionButton(label: string, className: string, type: 'button' | 'submit'): HTMLButtonElement {
  const button = element('button', className, label);
  button.type = type;
  return button;
}

interface MountedDialog {
  close(): void;
}

function mountDialog(
  nodes: readonly HTMLElement[],
  labelledBy: string,
  onCancel: () => void,
  initialFocus: HTMLElement,
  host: Element | null = null,
): MountedDialog {
  const dialog = document.createElement('dialog');
  dialog.className = 'card';
  dialog.setAttribute(DIALOG_ATTR, '');
  dialog.setAttribute('aria-labelledby', labelledBy);
  dialog.setAttribute('aria-modal', 'true');
  dialog.style.width = 'min(32rem, calc(100vw - 2rem))';
  for (const node of nodes) {
    dialog.appendChild(node);
  }
  const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  dialog.addEventListener('keydown', (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onCancel();
      return;
    }
    if (event.key !== 'Tab') {
      return;
    }
    const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE));
    const first = items[0];
    const last = items[items.length - 1];
    if (first === undefined || last === undefined) {
      return;
    }
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
  dialog.addEventListener('cancel', (event: Event) => {
    event.preventDefault();
    onCancel();
  });

  (host !== null && host.isConnected ? host : document.body).appendChild(dialog);
  if (typeof dialog.showModal === 'function') {
    try {
      dialog.showModal();
    } catch {
      dialog.setAttribute('open', '');
    }
  } else {
    dialog.setAttribute('open', '');
  }
  initialFocus.focus();

  return {
    close(): void {
      if (typeof dialog.close === 'function' && dialog.open) {
        dialog.close();
      }
      dialog.remove();
      if (previous !== null && previous.isConnected) {
        previous.focus();
      }
    },
  };
}

/** Asks "Delete this task?" with the task's title. Resolves true on Delete, false on Cancel or Escape. */
export function openDeleteDialog(title: string): Promise<boolean> {
  return new Promise<boolean>((resolve: (value: boolean) => void) => {
    const headingId = uniqueId('delete-task-heading');
    const heading = element('h2', undefined, 'Delete this task?');
    heading.id = headingId;
    const body = element('p', undefined, title);
    body.style.overflowWrap = 'anywhere';
    const cancel = actionButton('Cancel', 'btn', 'button');
    const confirm = actionButton('Delete', 'btn primary', 'button');
    const actions = element('div', 'actions');
    actions.append(cancel, confirm);

    let finished = false;
    let mounted: MountedDialog | null = null;
    const finish = (value: boolean): void => {
      if (finished) {
        return;
      }
      finished = true;
      mounted?.close();
      resolve(value);
    };
    mounted = mountDialog([heading, body, actions], headingId, () => finish(false), cancel);
    cancel.addEventListener('click', () => finish(false));
    confirm.addEventListener('click', () => finish(true));
  });
}

/**
 * Edits a task's title: an input pre-filled with the current title, Save and Cancel. Enter saves and Escape cancels.
 * A save that fails keeps the editor open with the typed text and the message beside it.
 */
export function openEditTitleDialog(request: EditTitleRequest): Promise<EditTitleResult> {
  return new Promise<EditTitleResult>((resolve: (value: EditTitleResult) => void) => {
    const headingId = uniqueId('edit-task-heading');
    const inputId = uniqueId('edit-task-title');
    const errorId = uniqueId('edit-task-error');

    const form = element('form');
    form.noValidate = true;
    const heading = element('h2', undefined, 'Edit task');
    heading.id = headingId;
    const label = element('label', undefined, 'Task title');
    label.htmlFor = inputId;
    const input = element('input', 'input');
    input.id = inputId;
    input.name = 'title';
    input.type = 'text';
    input.maxLength = TASK_TITLE_MAX_LENGTH;
    input.autocomplete = 'off';
    input.value = request.current;
    input.setAttribute('aria-describedby', errorId);
    const error = element('p', 'vw-field-error');
    error.id = errorId;
    error.setAttribute('role', 'alert');
    error.hidden = true;
    const cancel = actionButton('Cancel', 'btn', 'button');
    const save = actionButton('Save', 'btn primary', 'submit');
    const actions = element('div', 'actions');
    actions.append(cancel, save);
    form.append(heading, label, input, error, actions);

    let finished = false;
    let saving = false;
    let mounted: MountedDialog | null = null;
    const finish = (value: EditTitleResult): void => {
      if (finished) {
        return;
      }
      finished = true;
      mounted?.close();
      resolve(value);
    };

    const submit = async (): Promise<void> => {
      if (saving || finished) {
        return;
      }
      saving = true;
      save.disabled = true;
      let outcome: EditOutcome;
      try {
        outcome = await request.save(input.value);
      } catch {
        outcome = { kind: 'error', message: SAVE_FAILED_MESSAGE };
      }
      saving = false;
      save.disabled = false;
      if (outcome.kind === 'error') {
        error.textContent = outcome.message;
        error.hidden = false;
        input.setAttribute('aria-invalid', 'true');
        input.focus();
        return;
      }
      finish(outcome.kind);
    };

    form.addEventListener('submit', (event: Event) => {
      event.preventDefault();
      void submit();
    });
    cancel.addEventListener('click', () => finish('cancelled'));
    mounted = mountDialog([form], headingId, () => finish('cancelled'), input, request.host ?? null);
    input.select();
  });
}

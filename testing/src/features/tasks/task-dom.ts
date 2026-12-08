// src/features/tasks/task-dom.ts
//
// Small page helpers for the approved My Tasks screen: Enter in the "New task" field presses "Add task" (the approved
// add form has no <form>), focus goes back to the field after an add, and a row's controls can be found by task id.

export const NEW_TASK_INPUT_ID = 'newTask';
export const ADD_TASK_BUTTON_ID = 'addBtn';
const SCREEN_SELECTOR = '[data-screen="/"]';
const LOADING_SELECTOR = '.vw-loading';
const MAX_FOCUS_FRAMES = 300;

let enterInstalled = false;

function hasDocument(): boolean {
  return typeof document !== 'undefined' && typeof window !== 'undefined';
}

/** The "New task" field the person can type in now (not the loading skeleton's copy). */
export function liveNewTaskInput(): HTMLInputElement | null {
  if (!hasDocument()) return null;
  for (const node of Array.from(document.querySelectorAll(`${SCREEN_SELECTOR} input`))) {
    if (node instanceof HTMLInputElement && node.id === NEW_TASK_INPUT_ID && node.closest(LOADING_SELECTOR) === null) {
      return node;
    }
  }
  return null;
}

/** Enter in the "New task" field presses "Add task". Installed once per page. */
export function ensureEnterSubmitsNewTask(): void {
  if (enterInstalled || !hasDocument()) return;
  enterInstalled = true;
  document.addEventListener('keydown', (event: KeyboardEvent): void => {
    if (event.key !== 'Enter' || event.isComposing || event.defaultPrevented) return;
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || target.id !== NEW_TASK_INPUT_ID) return;
    if (target.closest(LOADING_SELECTOR) !== null) return;
    const screen = target.closest(SCREEN_SELECTOR);
    if (screen === null) return;
    const button = screen.querySelector(`#${ADD_TASK_BUTTON_ID}`);
    if (!(button instanceof HTMLButtonElement) || button.disabled) return;
    event.preventDefault();
    button.click();
  });
}

/** Empty the "New task" field. */
export function clearNewTaskField(): void {
  const input = liveNewTaskInput();
  if (input !== null) input.value = '';
}

/** Once the list has reloaded, put focus back in the (new) "New task" field. */
export function focusNewTaskWhenReady(): void {
  if (!hasDocument()) return;
  const original = liveNewTaskInput();
  let frames = 0;
  const step = (): void => {
    frames += 1;
    const input = liveNewTaskInput();
    if (input !== null && (original === null || input !== original || !original.isConnected)) {
      input.focus();
      return;
    }
    if (frames >= MAX_FOCUS_FRAMES) {
      if (input !== null) input.focus();
      return;
    }
    window.requestAnimationFrame(step);
  };
  window.requestAnimationFrame(step);
}

/** A control of the row showing task `id`: its checkbox, Edit or Delete button. */
export function rowControl(id: string, act: 'toggle' | 'edit' | 'delete'): HTMLElement | null {
  if (!hasDocument()) return null;
  for (const row of Array.from(document.querySelectorAll(`${SCREEN_SELECTOR} li[data-id]`))) {
    if (row.getAttribute('data-id') !== id || row.closest(LOADING_SELECTOR) !== null) continue;
    const control = row.querySelector(`[data-act="${act}"]`);
    return control instanceof HTMLElement ? control : null;
  }
  return null;
}

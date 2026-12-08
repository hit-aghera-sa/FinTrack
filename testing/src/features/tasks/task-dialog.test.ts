// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { DELETE_DIALOG_HEADING, DIALOG_TEST_ID, EDIT_ERROR_TEST_ID, openDeleteDialog, openEditDialog } from './task-dialog.js';

function dialog(): HTMLElement | null {
  return document.querySelector(`[data-testid="${DIALOG_TEST_ID}"]`);
}

function buttonNamed(name: string): HTMLButtonElement {
  const found = Array.from(document.querySelectorAll('button')).find((b: HTMLButtonElement) => b.textContent === name);
  if (found === undefined) throw new Error(`No button named ${name}`);
  return found;
}

function editInput(): HTMLInputElement {
  const input = dialog()?.querySelector('input');
  if (!(input instanceof HTMLInputElement)) throw new Error('No edit field');
  return input;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('openEditDialog', () => {
  it('shows the current wording and saves the trimmed new one', async () => {
    const pending = openEditDialog({ id: 'task-a', title: 'Water the plants' });
    expect(editInput().value).toBe('Water the plants');
    editInput().value = '  Water the herbs ';
    buttonNamed('Save').click();
    await expect(pending).resolves.toBe('Water the herbs');
    expect(dialog()).toBeNull();
  });

  it('blocks a wiped-out title and stays open', async () => {
    const pending = openEditDialog({ id: 'task-a', title: 'Water the plants' });
    editInput().value = '   ';
    buttonNamed('Save').click();
    const error = document.querySelector(`[data-testid="${EDIT_ERROR_TEST_ID}"]`);
    expect(error?.textContent).toBe('Enter some text for the task');
    expect(dialog()).not.toBeNull();
    buttonNamed('Cancel').click();
    await expect(pending).resolves.toBeNull();
  });

  it('saves on Enter and cancels on Escape', async () => {
    const saving = openEditDialog({ id: 'task-a', title: 'Water the plants' });
    editInput().value = 'Water the roses';
    editInput().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await expect(saving).resolves.toBe('Water the roses');

    const cancelling = openEditDialog({ id: 'task-a', title: 'Water the plants' });
    editInput().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await expect(cancelling).resolves.toBeNull();
    expect(dialog()).toBeNull();
  });
});

describe('openDeleteDialog', () => {
  it('asks with the task title and confirms', async () => {
    const pending = openDeleteDialog({ id: 'task-b', title: 'Renew car insurance' });
    expect(dialog()?.textContent).toContain(DELETE_DIALOG_HEADING);
    expect(dialog()?.textContent).toContain('Renew car insurance');
    buttonNamed('Delete').click();
    await expect(pending).resolves.toBe(true);
  });

  it('changes nothing on Cancel', async () => {
    const pending = openDeleteDialog({ id: 'task-b', title: 'Renew car insurance' });
    buttonNamed('Cancel').click();
    await expect(pending).resolves.toBe(false);
    expect(dialog()).toBeNull();
  });
});

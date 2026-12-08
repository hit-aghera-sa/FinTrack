// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TASK_TITLE_BLANK_MESSAGE } from '../../models/task.js';
import { openDeleteDialog, openEditTitleDialog, type EditOutcome } from './task-dialogs.js';

function dialog(): Element {
  const node = document.querySelector('[data-vw-task-dialog]');
  if (node === null) {
    throw new Error('No dialog is open');
  }
  return node;
}

function buttonNamed(name: string): HTMLButtonElement {
  const match = Array.from(dialog().querySelectorAll('button')).find(
    (button: HTMLButtonElement) => button.textContent === name,
  );
  if (match === undefined) {
    throw new Error(`No ${name} button`);
  }
  return match;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('delete dialog', () => {
  it('asks before deleting and shows the title', async () => {
    const answer = openDeleteDialog('Water the ferns');
    expect(dialog().querySelector('h2')?.textContent).toBe('Delete this task?');
    expect(dialog().textContent).toContain('Water the ferns');
    buttonNamed('Delete').click();
    await expect(answer).resolves.toBe(true);
    expect(document.querySelector('[data-vw-task-dialog]')).toBeNull();
  });

  it('changes nothing on Cancel', async () => {
    const answer = openDeleteDialog('Water the ferns');
    buttonNamed('Cancel').click();
    await expect(answer).resolves.toBe(false);
  });
});

describe('edit dialog', () => {
  it('keeps the editor open with the message until the title saves', async () => {
    const save = vi.fn(async (title: string): Promise<EditOutcome> =>
      title.trim() === '' ? { kind: 'error', message: TASK_TITLE_BLANK_MESSAGE } : { kind: 'saved' },
    );
    const result = openEditTitleDialog({ current: 'Water the ferns', save });
    const input = dialog().querySelector('input');
    if (!(input instanceof HTMLInputElement)) {
      throw new Error('No title input');
    }
    expect(input.value).toBe('Water the ferns');

    input.value = '   ';
    buttonNamed('Save').click();
    await vi.waitFor(() => {
      expect(dialog().textContent).toContain(TASK_TITLE_BLANK_MESSAGE);
    });

    input.value = 'Water the roses';
    buttonNamed('Save').click();
    await expect(result).resolves.toBe('saved');
    expect(save).toHaveBeenLastCalledWith('Water the roses');
  });

  it('discards the change on Cancel', async () => {
    const save = vi.fn(async (_title: string): Promise<EditOutcome> => ({ kind: 'saved' }));
    const result = openEditTitleDialog({ current: 'Water the ferns', save });
    buttonNamed('Cancel').click();
    await expect(result).resolves.toBe('cancelled');
    expect(save).not.toHaveBeenCalled();
  });
});

import { describe, it, expect } from 'vitest';
import { createInMemoryTaskRepository } from './in-memory-task-repository.js';
import type { Task } from '../models/task.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function seedTask(id: string, title: string, iso: string, done = false): Task {
  return { id, title, done, createdAt: new Date(iso) };
}

describe('createInMemoryTaskRepository', () => {
  it('starts empty without a seed', async () => {
    const repo = createInMemoryTaskRepository();
    expect(await repo.listAll()).toEqual([]);
  });

  it('creates tasks not done, with a generated id, in creation order', async () => {
    const repo = createInMemoryTaskRepository();
    const first = await repo.create({ title: 'Book dentist appointment' });
    const second = await repo.create({ title: 'Reply to Priya' });
    const third = await repo.create({ title: 'Water the plants' });

    expect(first.done).toBe(false);
    expect(first.id).toMatch(UUID_PATTERN);
    expect(first.createdAt).toBeInstanceOf(Date);
    const titles = (await repo.listAll()).map((task: Task) => task.title);
    expect(titles).toEqual(['Book dentist appointment', 'Reply to Priya', 'Water the plants']);
    expect(new Set([first.id, second.id, third.id]).size).toBe(3);
  });

  it('lists seeded tasks ordered by createdAt then id, done or not', async () => {
    const repo = createInMemoryTaskRepository([
      seedTask('b-task', 'Second at same time', '2026-12-02T09:00:00.000Z', true),
      seedTask('c-task', 'Third', '2026-12-03T09:00:00.000Z'),
      seedTask('a-task', 'First at same time', '2026-12-02T09:00:00.000Z'),
      seedTask('z-task', 'Oldest', '2026-12-01T09:00:00.000Z', true),
    ]);
    const ids = (await repo.listAll()).map((task: Task) => task.id);
    expect(ids).toEqual(['z-task', 'a-task', 'b-task', 'c-task']);
  });

  it('puts new tasks after seeded ones', async () => {
    const repo = createInMemoryTaskRepository([
      seedTask('future-task', 'Far future', '2999-01-01T00:00:00.000Z'),
    ]);
    await repo.create({ title: 'Added later' });
    const titles = (await repo.listAll()).map((task: Task) => task.title);
    expect(titles).toEqual(['Far future', 'Added later']);
  });

  it('updates a title and keeps done and position', async () => {
    const repo = createInMemoryTaskRepository();
    const first = await repo.create({ title: 'Renew library books' });
    await repo.create({ title: 'Water the plants' });
    await repo.setDone(first.id, true);

    const updated = await repo.updateTitle(first.id, 'Renew library books online');
    expect(updated).toEqual({ ...first, title: 'Renew library books online', done: true });
    const list = await repo.listAll();
    expect(list[0]?.id).toBe(first.id);
    expect(list[0]?.done).toBe(true);
  });

  it('sets and clears done', async () => {
    const repo = createInMemoryTaskRepository();
    const task = await repo.create({ title: 'Water the plants' });
    expect((await repo.setDone(task.id, true))?.done).toBe(true);
    expect((await repo.setDone(task.id, false))?.done).toBe(false);
  });

  it('returns null for an unknown or malformed id on update', async () => {
    const repo = createInMemoryTaskRepository();
    expect(await repo.updateTitle('6a1b2c3d-0000-4000-8000-000000000000', 'Anything')).toBeNull();
    expect(await repo.setDone('not-a-uuid', true)).toBeNull();
  });

  it('deletes permanently and reports unknown ids', async () => {
    const repo = createInMemoryTaskRepository();
    const task = await repo.create({ title: 'Pick up groceries' });
    expect(await repo.delete(task.id)).toBe(true);
    expect(await repo.listAll()).toEqual([]);
    expect(await repo.delete(task.id)).toBe(false);
    expect(await repo.updateTitle(task.id, 'Back again')).toBeNull();
  });

  it('hands out copies so callers cannot change stored tasks', async () => {
    const seed = [seedTask('seed-task', 'Original title', '2026-12-01T09:00:00.000Z')];
    const repo = createInMemoryTaskRepository(seed);
    seed[0].title = 'Changed seed';

    const [listed] = await repo.listAll();
    expect(listed?.title).toBe('Original title');
    if (listed !== undefined) {
      listed.title = 'Changed copy';
      listed.createdAt.setFullYear(1990);
    }
    const [again] = await repo.listAll();
    expect(again?.title).toBe('Original title');
    expect(again?.createdAt.toISOString()).toBe('2026-12-01T09:00:00.000Z');
  });
});

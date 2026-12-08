// src/features/tasks/use-my-tasks.ts
//
// The state of the My Tasks list as a React hook. Updates are NOT optimistic: a change shows only after the server
// confirms the database write, and the task it returns replaces the local copy. A failure sets a message and leaves
// the list as it was (a task that no longer exists is removed, SoW 3.8).
import { useCallback, useEffect, useRef, useState } from 'react';
import { parseTaskTitle } from '../../models/task.js';
import type { TaskDto } from '../../models/task.js';
import {
  DELETE_FAILED_MESSAGE,
  LOAD_FAILED_MESSAGE,
  SAVE_FAILED_MESSAGE,
  TASK_GONE_MESSAGE,
  UPDATE_FAILED_MESSAGE,
} from './task-messages.js';
import { isNotFound, tasksClient } from './tasks-client.js';

export type MyTasksStatus = 'loading' | 'ready' | 'error';

export interface MyTasksState {
  tasks: TaskDto[];
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  pendingIds: string[];
  reload(): Promise<void>;
  addTask(title: string): Promise<boolean>;
  editTask(id: string, title: string): Promise<boolean>;
  toggleDone(id: string, done: boolean): Promise<boolean>;
  deleteTask(id: string): Promise<boolean>;
}

/** The list with the saved task in place of its old copy (same position). */
export function replaceTask(tasks: readonly TaskDto[], saved: TaskDto): TaskDto[] {
  return tasks.map((task: TaskDto) => (task.id === saved.id ? saved : task));
}

/** The list without the task. */
export function withoutTask(tasks: readonly TaskDto[], id: string): TaskDto[] {
  return tasks.filter((task: TaskDto) => task.id !== id);
}

/** The list with a newly created task at the end (creation order). */
export function appendTask(tasks: readonly TaskDto[], created: TaskDto): TaskDto[] {
  return [...withoutTask(tasks, created.id), created];
}

export function useMyTasks(): MyTasksState {
  const [tasks, setTasks] = useState<TaskDto[]>([]);
  const [status, setStatus] = useState<MyTasksStatus>('loading');
  const [error, setError] = useState<string | null>(null);
  const [pendingIds, setPendingIds] = useState<string[]>([]);
  const mounted = useRef(true);
  const loads = useRef(0);
  const inFlight = useRef(new Set<string>());

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const reload = useCallback(async (): Promise<void> => {
    const ticket = ++loads.current;
    setStatus('loading');
    setError(null);
    try {
      const list = await tasksClient.list();
      if (!mounted.current || ticket !== loads.current) {
        return;
      }
      setTasks(list);
      setStatus('ready');
    } catch {
      if (!mounted.current || ticket !== loads.current) {
        return;
      }
      setError(LOAD_FAILED_MESSAGE);
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const runForTask = useCallback(
    async (id: string, failMessage: string, run: () => Promise<TaskDto | null>): Promise<boolean> => {
      if (inFlight.current.has(id)) {
        return false;
      }
      inFlight.current.add(id);
      setPendingIds(Array.from(inFlight.current));
      try {
        const saved = await run();
        if (mounted.current) {
          setTasks((previous: TaskDto[]) => (saved === null ? withoutTask(previous, id) : replaceTask(previous, saved)));
          setError(null);
        }
        return true;
      } catch (failure: unknown) {
        if (mounted.current) {
          if (isNotFound(failure)) {
            setTasks((previous: TaskDto[]) => withoutTask(previous, id));
            setError(TASK_GONE_MESSAGE);
          } else {
            setError(failMessage);
          }
        }
        return false;
      } finally {
        inFlight.current.delete(id);
        if (mounted.current) {
          setPendingIds(Array.from(inFlight.current));
        }
      }
    },
    [],
  );

  const addTask = useCallback(async (title: string): Promise<boolean> => {
    const parsed = parseTaskTitle(title);
    if (!parsed.ok) {
      setError(parsed.error);
      return false;
    }
    try {
      const created = await tasksClient.create(parsed.title);
      if (mounted.current) {
        setTasks((previous: TaskDto[]) => appendTask(previous, created));
        setError(null);
      }
      return true;
    } catch {
      if (mounted.current) {
        setError(SAVE_FAILED_MESSAGE);
      }
      return false;
    }
  }, []);

  const editTask = useCallback(
    async (id: string, title: string): Promise<boolean> => {
      const parsed = parseTaskTitle(title);
      if (!parsed.ok) {
        setError(parsed.error);
        return false;
      }
      const clean = parsed.title;
      return runForTask(id, SAVE_FAILED_MESSAGE, () => tasksClient.updateTitle(id, clean));
    },
    [runForTask],
  );

  const toggleDone = useCallback(
    async (id: string, done: boolean): Promise<boolean> =>
      runForTask(id, UPDATE_FAILED_MESSAGE, () => tasksClient.setDone(id, done)),
    [runForTask],
  );

  const deleteTask = useCallback(
    async (id: string): Promise<boolean> =>
      runForTask(id, DELETE_FAILED_MESSAGE, async (): Promise<null> => {
        await tasksClient.remove(id);
        return null;
      }),
    [runForTask],
  );

  return { tasks, status, error, pendingIds, reload, addTask, editTask, toggleDone, deleteTask };
}

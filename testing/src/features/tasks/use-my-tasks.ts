// src/features/tasks/use-my-tasks.ts
//
// The My Tasks state as a React hook. Nothing is optimistic: every change is written by the API first and only then
// shown. A row whose request is in flight is listed in pendingIds so its controls can be disabled.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Todo } from '../../models/todo.js';
import { validateTodoTitle } from '../../models/todo-validation.js';
import { todosClient, type TodosClient } from './api/todos-client.js';
import {
  changeFailedMessage,
  countRemaining,
  isNotFound,
  LOAD_FAILED_MESSAGE,
  orderNewestFirst,
  replaceTodo,
  TASK_GONE_MESSAGE,
  withoutTodo,
} from './my-tasks-model.js';

export type ActionResult = { ok: true } | { ok: false; message: string };

export type MyTasksStatus = 'loading' | 'ready' | 'error';

export interface MyTasksController {
  todos: Todo[];
  status: 'loading' | 'ready' | 'error';
  loadError: string | null;
  pendingIds: string[];
  remainingCount: number;
  reload(): Promise<void>;
  addTodo(title: string): Promise<ActionResult>;
  renameTodo(id: string, title: string): Promise<ActionResult>;
  removeTodo(id: string): Promise<ActionResult>;
  toggleDone(id: string): Promise<ActionResult>;
}

/** The My Tasks list, loaded on mount, with the actions that change it. */
export function useMyTasks(client: TodosClient = todosClient): MyTasksController {
  const [todos, setTodosState] = useState<Todo[]>([]);
  const [status, setStatus] = useState<MyTasksStatus>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pendingIds, setPendingIds] = useState<string[]>([]);
  const todosRef = useRef<Todo[]>([]);
  const mounted = useRef(true);
  const loadTicket = useRef(0);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const setTodos = useCallback((update: (previous: Todo[]) => Todo[]): void => {
    const next = update(todosRef.current);
    todosRef.current = next;
    if (mounted.current) setTodosState(next);
  }, []);

  const markPending = useCallback((id: string, pending: boolean): void => {
    setPendingIds((previous: string[]) => {
      if (pending) return previous.includes(id) ? previous : [...previous, id];
      return previous.filter((value: string) => value !== id);
    });
  }, []);

  const reload = useCallback(async (): Promise<void> => {
    loadTicket.current += 1;
    const ticket = loadTicket.current;
    setStatus('loading');
    setLoadError(null);
    try {
      const list = await client.list();
      if (!mounted.current || ticket !== loadTicket.current) return;
      setTodos(() => orderNewestFirst(list));
      setStatus('ready');
    } catch {
      if (!mounted.current || ticket !== loadTicket.current) return;
      setLoadError(LOAD_FAILED_MESSAGE);
      setStatus('error');
    }
  }, [client, setTodos]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const runOnRow = useCallback(
    async (id: string, work: () => Promise<void>): Promise<ActionResult> => {
      markPending(id, true);
      try {
        await work();
        return { ok: true };
      } catch (error: unknown) {
        if (isNotFound(error)) setTodos((previous: Todo[]) => withoutTodo(previous, id));
        return { ok: false, message: changeFailedMessage(error) };
      } finally {
        markPending(id, false);
      }
    },
    [markPending, setTodos],
  );

  const addTodo = useCallback(
    async (title: string): Promise<ActionResult> => {
      const check = validateTodoTitle(title);
      if (!check.ok) return { ok: false, message: check.message };
      try {
        const created = await client.create({ title: check.title });
        setTodos((previous: Todo[]) => orderNewestFirst([...withoutTodo(previous, created.id), created]));
        return { ok: true };
      } catch (error: unknown) {
        return { ok: false, message: changeFailedMessage(error) };
      }
    },
    [client, setTodos],
  );

  const renameTodo = useCallback(
    async (id: string, title: string): Promise<ActionResult> => {
      const check = validateTodoTitle(title);
      if (!check.ok) return { ok: false, message: check.message };
      return runOnRow(id, async (): Promise<void> => {
        const saved = await client.rename(id, { title: check.title });
        setTodos((previous: Todo[]) => replaceTodo(previous, saved));
      });
    },
    [client, runOnRow, setTodos],
  );

  const removeTodo = useCallback(
    async (id: string): Promise<ActionResult> =>
      runOnRow(id, async (): Promise<void> => {
        await client.remove(id);
        setTodos((previous: Todo[]) => withoutTodo(previous, id));
      }),
    [client, runOnRow, setTodos],
  );

  const toggleDone = useCallback(
    async (id: string): Promise<ActionResult> => {
      const current = todosRef.current.find((todo: Todo) => todo.id === id);
      if (current === undefined) return { ok: false, message: TASK_GONE_MESSAGE };
      return runOnRow(id, async (): Promise<void> => {
        const saved = await client.setDone(id, { done: !current.done });
        setTodos((previous: Todo[]) => replaceTodo(previous, saved));
      });
    },
    [client, runOnRow, setTodos],
  );

  const remainingCount = useMemo(() => countRemaining(todos), [todos]);

  return { todos, status, loadError, pendingIds, remainingCount, reload, addTodo, renameTodo, removeTodo, toggleDone };
}

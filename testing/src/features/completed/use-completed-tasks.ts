// src/features/completed/use-completed-tasks.ts
//
// The Completed tasks page's state. It loads every todo from the API and lists the finished ones. Marking one as not
// done is never optimistic: the task leaves the page only once the server has saved the change.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Todo } from '../../models/todo.js';
import { todosClient, type TodosClient } from '../tasks/api/todos-client.js';
import {
  failureMessage,
  finishedTasks,
  isGone,
  movedBackNotice,
  progressOf,
  replaceTodo,
  withoutTodo,
  type Progress,
} from './completed-model.js';

export type CompletedStatus = 'loading' | 'ready' | 'error';

export interface CompletedTasksController {
  status: CompletedStatus;
  /** Every todo, as the server last confirmed it. */
  todos: Todo[];
  /** The finished todos, newest first. */
  finished: Todo[];
  progress: Progress;
  /** Todos whose change is being saved. */
  pendingIds: string[];
  /** The last change's failure, shown inline. */
  message: string | null;
  /** The last change's success, announced politely. */
  notice: string | null;
  reload(): Promise<void>;
  /** Set a finished task back to not done; resolves true once the server has saved it. */
  markNotDone(id: string): Promise<boolean>;
}

/** The Completed tasks state, loaded on mount. */
export function useCompletedTasks(client: TodosClient = todosClient): CompletedTasksController {
  const [todos, setTodos] = useState<Todo[]>([]);
  const [status, setStatus] = useState<CompletedStatus>('loading');
  const [pendingIds, setPendingIds] = useState<string[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const mounted = useRef(true);
  const loadTicket = useRef(0);
  const pending = useRef<Set<string>>(new Set<string>());

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const reload = useCallback(async (): Promise<void> => {
    loadTicket.current += 1;
    const ticket = loadTicket.current;
    setStatus('loading');
    setMessage(null);
    setNotice(null);
    try {
      const list = await client.list();
      if (!mounted.current || ticket !== loadTicket.current) return;
      setTodos(list);
      setStatus('ready');
    } catch {
      if (!mounted.current || ticket !== loadTicket.current) return;
      setStatus('error');
    }
  }, [client]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const markNotDone = useCallback(
    async (id: string): Promise<boolean> => {
      if (pending.current.has(id)) return false;
      pending.current.add(id);
      setPendingIds(Array.from(pending.current));
      setMessage(null);
      setNotice(null);
      try {
        const saved = await client.setDone(id, { done: false });
        if (mounted.current) {
          setTodos((previous: Todo[]) => replaceTodo(previous, saved));
          setNotice(movedBackNotice(saved.title));
        }
        return true;
      } catch (error: unknown) {
        if (mounted.current) {
          if (isGone(error)) setTodos((previous: Todo[]) => withoutTodo(previous, id));
          setMessage(failureMessage(error));
        }
        return false;
      } finally {
        pending.current.delete(id);
        if (mounted.current) setPendingIds(Array.from(pending.current));
      }
    },
    [client],
  );

  const finished = useMemo(() => finishedTasks(todos), [todos]);
  const progress = useMemo(() => progressOf(todos), [todos]);

  return { status, todos, finished, progress, pendingIds, message, notice, reload, markNotDone };
}

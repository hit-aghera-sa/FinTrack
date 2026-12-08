// src/features/completed/CompletedTasksPage.tsx
//
// The Completed tasks page: progress as "X of Y done" and every finished task, each with a control that moves it
// back to not done once the server has saved it. It returns only its own content; the app's chrome is drawn around it.
import { useRef } from 'react';
import { Link } from '../../mockup-router';
import type { Todo } from '../../models/todo.js';
import { todosClient, type TodosClient } from '../tasks/api/todos-client.js';
import {
  COMPLETED_MESSAGES,
  COMPLETED_PAGE_TITLE,
  emptyMessage,
  MARK_NOT_DONE_LABEL,
  MY_TASKS_PATH,
  progressLabel,
} from './completed-model.js';
import { useCompletedTasks } from './use-completed-tasks.js';
import './completed.css';

/** The test hook on the page's root element. */
export const COMPLETED_PAGE_TEST_ID = 'completed-tasks-progress-page-page';

/** Test hooks on the page's parts. */
export const COMPLETED_TEST_IDS = {
  loading: 'completed-tasks-progress-page-loading',
  error: 'completed-tasks-progress-page-error',
  retry: 'completed-tasks-progress-page-retry',
  progress: 'completed-tasks-progress-page-progress',
  empty: 'completed-tasks-progress-page-empty',
  list: 'completed-tasks-progress-page-list',
  row: 'completed-tasks-progress-page-row',
  markNotDone: 'completed-tasks-progress-page-mark-not-done',
  message: 'completed-tasks-progress-page-message',
  notice: 'completed-tasks-progress-page-notice',
} as const;

export interface CompletedTasksPageProps {
  /** The todo API client; the app's own todosClient unless a caller passes another. */
  client?: TodosClient;
}

/** The Completed tasks page. */
export function CompletedTasksPage({ client = todosClient }: CompletedTasksPageProps): JSX.Element {
  const controller = useCompletedTasks(client);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { status, finished, progress, pendingIds, message, notice } = controller;

  const handleMarkNotDone = (todo: Todo): void => {
    void controller.markNotDone(todo.id).then((saved: boolean) => {
      if (saved) headingRef.current?.focus();
    });
  };

  const handleRetry = (): void => {
    void controller.reload();
  };

  const empty = emptyMessage(progress);

  return (
    <section className="completed-page" data-testid={COMPLETED_PAGE_TEST_ID} aria-labelledby="completed-tasks-heading">
      <h2 id="completed-tasks-heading" className="completed-heading" ref={headingRef} tabIndex={-1}>
        {COMPLETED_PAGE_TITLE}
      </h2>
      <p className="completed-intro">{COMPLETED_MESSAGES.intro}</p>

      {status === 'loading' ? (
        <div className="completed-state" role="status" data-testid={COMPLETED_TEST_IDS.loading}>
          <span className="completed-spinner" aria-hidden="true" />
          <p>{COMPLETED_MESSAGES.loading}</p>
        </div>
      ) : null}

      {status === 'error' ? (
        <div className="completed-state" role="alert" data-testid={COMPLETED_TEST_IDS.error}>
          <p>{COMPLETED_MESSAGES.loadFailed}</p>
          <button
            type="button"
            className="completed-button completed-button-primary"
            data-testid={COMPLETED_TEST_IDS.retry}
            onClick={handleRetry}
          >
            Retry
          </button>
        </div>
      ) : null}

      {status === 'ready' ? (
        <>
          <div className="completed-card" data-testid={COMPLETED_TEST_IDS.progress}>
            <p className="completed-progress-label" aria-live="polite">
              {progressLabel(progress)}
            </p>
            <div
              className="completed-meter"
              role="progressbar"
              aria-label="Tasks done"
              aria-valuemin={0}
              aria-valuemax={progress.total}
              aria-valuenow={progress.done}
              aria-valuetext={progressLabel(progress)}
            >
              <div className="completed-meter-fill" style={{ width: `${progress.percent}%` }} />
            </div>
          </div>

          {message !== null ? (
            <p className="completed-alert" role="alert" data-testid={COMPLETED_TEST_IDS.message}>
              {message}
            </p>
          ) : null}

          {notice !== null ? (
            <p className="completed-notice" role="status" data-testid={COMPLETED_TEST_IDS.notice}>
              {notice}
            </p>
          ) : null}

          {empty !== null ? (
            <div className="completed-state" data-testid={COMPLETED_TEST_IDS.empty}>
              <p>{empty}</p>
              <Link to={MY_TASKS_PATH} className="completed-link">
                Go to My Tasks
              </Link>
            </div>
          ) : (
            <table className="completed-table" data-testid={COMPLETED_TEST_IDS.list}>
              <caption className="completed-visually-hidden">Finished tasks</caption>
              <thead>
                <tr>
                  <th scope="col">Task</th>
                  <th scope="col">Status</th>
                  <th scope="col">
                    <span className="completed-visually-hidden">Action</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {finished.map((todo: Todo) => {
                  const saving = pendingIds.includes(todo.id);
                  return (
                    <tr key={todo.id} data-testid={COMPLETED_TEST_IDS.row} data-todo-id={todo.id}>
                      <td>
                        <span className="completed-title">{todo.title}</span>
                      </td>
                      <td>
                        <span className="completed-badge">Done</span>
                      </td>
                      <td className="completed-cell-action">
                        <button
                          type="button"
                          className="completed-button"
                          data-testid={COMPLETED_TEST_IDS.markNotDone}
                          disabled={saving}
                          aria-busy={saving}
                          onClick={() => handleMarkNotDone(todo)}
                        >
                          {saving ? COMPLETED_MESSAGES.saving : MARK_NOT_DONE_LABEL}
                          <span className="completed-visually-hidden">: {todo.title}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </>
      ) : null}
    </section>
  );
}

export default CompletedTasksPage;

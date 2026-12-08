// src/features/task-summary/TaskSummaryPage.tsx
//
// The read-only Task progress summary page (/summary). It loads the tasks from the API and shows the total, done and
// still-open counts with a percentage-complete bar, plus a link back to My Tasks. Nothing can be changed here.
import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { Link } from '../../mockup-router.js';
import type { TaskDto } from '../../models/task.js';
import { tasksClient } from '../tasks/tasks-client.js';
import {
  SUMMARY_EMPTY_MESSAGE,
  SUMMARY_LOAD_FAILED_MESSAGE,
  SUMMARY_LOADING_MESSAGE,
  percentText,
  progressSentence,
  summariseTasks,
  type TaskProgressSummary,
} from './summary.js';
import './task-summary.css';

/** The address of this page. */
export const TASK_SUMMARY_PATH = '/summary';

/** The page title, shown as its heading. */
export const TASK_SUMMARY_TITLE = 'Task progress summary';

/** The address of the My Tasks screen. */
export const MY_TASKS_PATH = '/';

export interface TaskSummaryPageProps {
  /** Where the tasks come from; the app's task API unless a caller passes another source. */
  loadTasks?: () => Promise<TaskDto[]>;
}

type PageState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; summary: TaskProgressSummary };

const defaultLoadTasks = (): Promise<TaskDto[]> => tasksClient.list();

function SummaryDetails({ summary }: { summary: TaskProgressSummary }): ReactElement {
  return (
    <>
      <p className="tps-intro" data-testid="task-progress-summary-page-sentence">
        {progressSentence(summary)}
      </p>
      <table className="tps-table" data-testid="task-progress-summary-page-table">
        <caption className="tps-intro" style={{ textAlign: 'left', paddingBottom: '0.25rem' }}>
          Task counts
        </caption>
        <tbody>
          <tr>
            <th scope="row">Total tasks</th>
            <td data-testid="task-progress-summary-page-total">{summary.total}</td>
          </tr>
          <tr>
            <th scope="row">Done</th>
            <td data-testid="task-progress-summary-page-done">{summary.done}</td>
          </tr>
          <tr>
            <th scope="row">Still open</th>
            <td data-testid="task-progress-summary-page-open">{summary.open}</td>
          </tr>
        </tbody>
      </table>
      <div className="tps-progress">
        <div className="tps-progress-head">
          <span id="task-progress-summary-page-bar-label">Progress</span>
          <span className="tps-progress-percent" data-testid="task-progress-summary-page-percent">
            {percentText(summary)}
          </span>
        </div>
        <div
          className="tps-bar"
          role="progressbar"
          aria-labelledby="task-progress-summary-page-bar-label"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={summary.percentComplete}
          aria-valuetext={percentText(summary)}
          data-testid="task-progress-summary-page-bar"
        >
          <div className="tps-bar-fill" style={{ width: `${summary.percentComplete}%` }} />
        </div>
      </div>
    </>
  );
}

export function TaskSummaryPage({ loadTasks = defaultLoadTasks }: TaskSummaryPageProps): ReactElement {
  const [state, setState] = useState<PageState>({ status: 'loading' });
  const mounted = useRef(true);
  const ticket = useRef(0);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(async (): Promise<void> => {
    const mine = ++ticket.current;
    setState({ status: 'loading' });
    try {
      const tasks = await loadTasks();
      if (!mounted.current || mine !== ticket.current) {
        return;
      }
      setState({ status: 'ready', summary: summariseTasks(tasks) });
    } catch {
      if (!mounted.current || mine !== ticket.current) {
        return;
      }
      setState({ status: 'error' });
    }
  }, [loadTasks]);

  useEffect(() => {
    void load();
  }, [load]);

  let body: ReactElement;
  if (state.status === 'loading') {
    body = (
      <p className="tps-state" role="status" data-testid="task-progress-summary-page-loading">
        {SUMMARY_LOADING_MESSAGE}
      </p>
    );
  } else if (state.status === 'error') {
    body = (
      <div className="tps-actions" data-testid="task-progress-summary-page-error">
        <p className="tps-error" role="alert">
          {SUMMARY_LOAD_FAILED_MESSAGE}
        </p>
        <button
          type="button"
          className="tps-button"
          data-testid="task-progress-summary-page-retry"
          onClick={() => {
            void load();
          }}
        >
          Try again
        </button>
      </div>
    );
  } else if (state.summary.total === 0) {
    body = (
      <p className="tps-state" data-testid="task-progress-summary-page-empty">
        {SUMMARY_EMPTY_MESSAGE}
      </p>
    );
  } else {
    body = <SummaryDetails summary={state.summary} />;
  }

  return (
    <section
      className="tps-page"
      aria-labelledby="task-progress-summary-page-title"
      aria-busy={state.status === 'loading'}
      data-testid="task-progress-summary-page-page"
    >
      <div className="tps-card">
        <h2 className="tps-title" id="task-progress-summary-page-title">
          {TASK_SUMMARY_TITLE}
        </h2>
        {body}
      </div>
      <div className="tps-actions">
        <Link to={MY_TASKS_PATH} className="tps-link" data-testid="task-progress-summary-page-back">
          Back to My Tasks
        </Link>
      </div>
    </section>
  );
}

export default TaskSummaryPage;

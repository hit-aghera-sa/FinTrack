// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { TaskDto } from '../../models/task.js';
import { TASK_SUMMARY_ROUTES } from './routes.js';
import { SUMMARY_EMPTY_MESSAGE, SUMMARY_LOAD_FAILED_MESSAGE, SUMMARY_LOADING_MESSAGE } from './summary.js';
import { TaskSummaryPage } from './TaskSummaryPage.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

const IDS = [
  '0a1b2c3d-0000-4000-8000-00000000000a',
  '0a1b2c3d-0000-4000-8000-00000000000b',
  '0a1b2c3d-0000-4000-8000-00000000000c',
  '0a1b2c3d-0000-4000-8000-00000000000d',
];

function task(title: string, done: boolean, index: number): TaskDto {
  return {
    id: IDS[index] ?? IDS[0] ?? '',
    title,
    done,
    createdAt: new Date(Date.UTC(2024, 0, index + 1)).toISOString(),
  };
}

const SAMPLE: TaskDto[] = [
  task('Buy milk', true, 0),
  task('Call the plumber', false, 1),
  task('Water the plants', true, 2),
  task('Book dentist visit', false, 3),
];

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
});

async function renderPage(loadTasks: () => Promise<TaskDto[]>): Promise<void> {
  await act(async () => {
    root.render(<TaskSummaryPage loadTasks={loadTasks} />);
  });
  await flush();
}

async function flush(): Promise<void> {
  await act(async () => {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
    });
  });
}

function byTestId(id: string): Element | null {
  return container.querySelector(`[data-testid="task-progress-summary-page-${id}"]`);
}

describe('TaskSummaryPage', () => {
  it('shows the loading state while the tasks load', async () => {
    let release: (tasks: TaskDto[]) => void = (_tasks: TaskDto[]) => undefined;
    const pending = new Promise<TaskDto[]>((resolve) => {
      release = resolve;
    });
    await renderPage(() => pending);
    expect(byTestId('page')).not.toBeNull();
    expect(byTestId('loading')?.textContent).toBe(SUMMARY_LOADING_MESSAGE);
    expect(container.textContent).toContain('Task progress summary');
    await act(async () => {
      release([]);
    });
  });

  it('shows the total, done and open counts with the percentage bar', async () => {
    await renderPage(() => Promise.resolve(SAMPLE));
    expect(container.textContent).toContain('Task progress summary');
    expect(byTestId('total')?.textContent).toBe('4');
    expect(byTestId('done')?.textContent).toBe('2');
    expect(byTestId('open')?.textContent).toBe('2');
    expect(byTestId('percent')?.textContent).toBe('50% complete');
    expect(byTestId('sentence')?.textContent).toBe('2 of 4 tasks done');
    const bar = byTestId('bar');
    expect(bar?.getAttribute('role')).toBe('progressbar');
    expect(bar?.getAttribute('aria-valuenow')).toBe('50');
    expect(container.textContent).not.toContain(IDS[0] ?? 'none');
  });

  it('shows the empty message when there are no tasks', async () => {
    await renderPage(() => Promise.resolve([]));
    expect(byTestId('empty')?.textContent).toBe(SUMMARY_EMPTY_MESSAGE);
    expect(byTestId('table')).toBeNull();
  });

  it('shows an error with a retry that loads again', async () => {
    let calls = 0;
    const load = (): Promise<TaskDto[]> => {
      calls += 1;
      return calls === 1 ? Promise.reject(new Error('server down')) : Promise.resolve(SAMPLE);
    };
    await renderPage(load);
    expect(byTestId('error')?.textContent).toContain(SUMMARY_LOAD_FAILED_MESSAGE);
    const retry = byTestId('retry');
    expect(retry).not.toBeNull();
    await act(async () => {
      retry?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await flush();
    expect(calls).toBe(2);
    expect(byTestId('error')).toBeNull();
    expect(byTestId('total')?.textContent).toBe('4');
  });

  it('links back to My Tasks', async () => {
    await renderPage(() => Promise.resolve(SAMPLE));
    const back = byTestId('back');
    expect(back?.getAttribute('href')).toBe('/');
    expect(back?.textContent).toBe('Back to My Tasks');
  });
});

describe('TASK_SUMMARY_ROUTES', () => {
  it('lists the summary page at /summary', () => {
    const route = TASK_SUMMARY_ROUTES.find((entry) => entry.path === '/summary');
    expect(route).toBeDefined();
    expect(route?.title).toBe('Task progress summary');
  });
});

import { describe, expect, it } from 'vitest';
import {
  percentText,
  progressSentence,
  summariseTasks,
  taskCountText,
} from './summary.js';

describe('summariseTasks', () => {
  it('gives zeros for an empty list', () => {
    expect(summariseTasks([])).toEqual({ total: 0, done: 0, open: 0, percentComplete: 0 });
  });

  it('counts done and open tasks and the percentage complete', () => {
    const summary = summariseTasks([{ done: true }, { done: false }, { done: true }, { done: false }, { done: false }]);
    expect(summary).toEqual({ total: 5, done: 2, open: 3, percentComplete: 40 });
  });

  it('rounds down so 100% means every task is done', () => {
    const tasks = Array.from({ length: 200 }, (_value: unknown, index: number) => ({ done: index !== 0 }));
    expect(summariseTasks(tasks).percentComplete).toBe(99);
    expect(summariseTasks([{ done: true }, { done: true }]).percentComplete).toBe(100);
  });

  it('gives 0% when nothing is done', () => {
    expect(summariseTasks([{ done: false }, { done: false }]).percentComplete).toBe(0);
  });
});

describe('summary wording', () => {
  it('pluralises the task count', () => {
    expect(taskCountText(0)).toBe('0 tasks');
    expect(taskCountText(1)).toBe('1 task');
    expect(taskCountText(7)).toBe('7 tasks');
  });

  it('describes progress as a sentence and a percentage', () => {
    const summary = summariseTasks([{ done: true }, { done: false }, { done: false }, { done: false }]);
    expect(progressSentence(summary)).toBe('1 of 4 tasks done');
    expect(percentText(summary)).toBe('25% complete');
    expect(progressSentence(summariseTasks([{ done: true }]))).toBe('1 of 1 task done');
  });
});

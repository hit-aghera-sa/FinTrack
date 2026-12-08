import { describe, expect, it } from 'vitest';
import { COMPLETED_ROUTES } from './routes.js';
import { CompletedTasksPage } from './CompletedTasksPage.js';

describe('COMPLETED_ROUTES', () => {
  it('registers the Completed tasks page at /completed', () => {
    expect(COMPLETED_ROUTES).toHaveLength(1);
    const route = COMPLETED_ROUTES[0];
    expect(route?.path).toBe('/completed');
    expect(route?.title).toBe('Completed tasks');
    expect(route?.element.type).toBe(CompletedTasksPage);
    expect(route?.render({}).type).toBe(CompletedTasksPage);
  });
});

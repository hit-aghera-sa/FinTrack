import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppExtraProviders, AppProviders, CORE_ROOT_TEST_ID } from './app-providers.js';

describe('AppProviders', () => {
  it('renders its children unchanged', () => {
    const html = renderToStaticMarkup(createElement(AppProviders, { children: createElement('p', null, 'My Tasks') }));
    expect(html).toBe('<p>My Tasks</p>');
  });
});

describe('AppExtraProviders', () => {
  it('wraps the app in a box-less element carrying the lane test hook', () => {
    const html = renderToStaticMarkup(
      createElement(AppExtraProviders, { children: createElement('p', null, 'Add task') }),
    );
    expect(CORE_ROOT_TEST_ID).toBe('open-access-session-http-core-page');
    expect(html).toContain(`data-testid="${CORE_ROOT_TEST_ID}"`);
    expect(html).toContain('display:contents');
    expect(html).toContain('<p>Add task</p>');
  });
});

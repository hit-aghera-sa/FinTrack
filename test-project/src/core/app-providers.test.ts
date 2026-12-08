import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { APP_PROVIDERS_TEST_ID, AppExtraProviders, AppProviders } from './app-providers.js';

describe('AppProviders', () => {
  it('passes its children through inside the test hook', () => {
    const html = renderToStaticMarkup(createElement(AppProviders, null, createElement('p', null, 'My Tasks')));
    expect(html).toContain('<p>My Tasks</p>');
    expect(html).toContain(`data-testid="${APP_PROVIDERS_TEST_ID}"`);
    expect(html).toContain('display:contents');
  });

  it('is what AppExtraProviders renders around the application', () => {
    const html = renderToStaticMarkup(createElement(AppExtraProviders, null, createElement('span', null, 'Water the plants')));
    expect(html).toContain('<span>Water the plants</span>');
    expect(html).toContain(`data-testid="${APP_PROVIDERS_TEST_ID}"`);
  });
});

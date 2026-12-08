import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  HTTP_ERROR_CODE,
  HTTP_ERROR_MESSAGE,
  INVALID_PATH_CODE,
  NETWORK_ERROR_CODE,
  NETWORK_ERROR_MESSAGE,
  UNEXPECTED_RESPONSE_CODE,
  apiRequest,
  isApiErrorBody,
} from './http.js';

type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

let fetchMock: ReturnType<typeof vi.fn<FetchFn>>;

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function headersOf(init: RequestInit | undefined): Record<string, string> {
  return (init?.headers ?? {}) as Record<string, string>;
}

beforeEach(() => {
  fetchMock = vi.fn<FetchFn>();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('apiRequest', () => {
  it('GETs JSON from the same origin with credentials and no content-type', async () => {
    fetchMock.mockImplementation(async () => jsonResponse(200, [{ title: 'Water the plants' }]));
    const result = await apiRequest<Array<{ title: string }>>('/api/todos');
    expect(result).toEqual([{ title: 'Water the plants' }]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/todos');
    expect(init?.method).toBe('GET');
    expect(init?.credentials).toBe('include');
    expect(headersOf(init).accept).toBe('application/json');
    expect(headersOf(init)['content-type']).toBeUndefined();
    expect(init?.body).toBeUndefined();
  });

  it('sends a JSON body with a content-type header', async () => {
    fetchMock.mockImplementation(async () => jsonResponse(201, { title: 'Buy milk' }));
    const result = await apiRequest<{ title: string }>('/api/todos', { method: 'POST', body: { title: 'Buy milk' } });
    expect(result).toEqual({ title: 'Buy milk' });
    const [, init] = fetchMock.mock.calls[0];
    expect(init?.method).toBe('POST');
    expect(headersOf(init)['content-type']).toBe('application/json');
    expect(init?.body).toBe(JSON.stringify({ title: 'Buy milk' }));
  });

  it('resolves undefined for 204 No Content', async () => {
    fetchMock.mockImplementation(async () => new Response(null, { status: 204 }));
    const result = await apiRequest<void>('/api/todos/abc', { method: 'DELETE' });
    expect(result).toBeUndefined();
  });

  it('throws ApiError with the ApiErrorBody code and message for a non-2xx answer', async () => {
    fetchMock.mockImplementation(async () =>
      jsonResponse(400, { error: 'validation_failed', message: 'Enter some text for the task' }),
    );
    const error = await apiRequest('/api/todos', { method: 'POST', body: { title: ' ' } }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ status: 400, code: 'validation_failed', message: 'Enter some text for the task' });
  });

  it('throws ApiError with the generic code when the error body is not an ApiErrorBody', async () => {
    fetchMock.mockImplementation(async () => new Response('<html>Bad gateway</html>', { status: 502 }));
    const error = await apiRequest('/api/todos').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 502, code: HTTP_ERROR_CODE, message: HTTP_ERROR_MESSAGE });
  });

  it('throws a network ApiError with status 0 when fetch fails', async () => {
    fetchMock.mockImplementation(async () => {
      throw new TypeError('Failed to fetch');
    });
    const error = await apiRequest('/api/todos').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 0, code: NETWORK_ERROR_CODE, message: NETWORK_ERROR_MESSAGE });
  });

  it('throws when a 2xx body is not JSON', async () => {
    fetchMock.mockImplementation(async () => new Response('not json', { status: 200 }));
    const error = await apiRequest('/api/todos').catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 200, code: UNEXPECTED_RESPONSE_CODE });
  });

  it('refuses an address outside the app without calling fetch', async () => {
    const error = await apiRequest('https://example.org/api/todos').catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 0, code: INVALID_PATH_CODE });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('isApiErrorBody', () => {
  it('accepts the API error body and rejects other shapes', () => {
    expect(isApiErrorBody({ error: 'not_found', message: 'Task not found' })).toBe(true);
    expect(isApiErrorBody({ error: 'Bad Request', message: 'x' })).toBe(false);
    expect(isApiErrorBody(null)).toBe(false);
    expect(isApiErrorBody('not_found')).toBe(false);
  });
});

describe('ApiError', () => {
  it('carries status, code and message', () => {
    const error = new ApiError(404, 'not_found', 'Task not found');
    expect(error.status).toBe(404);
    expect(error.code).toBe('not_found');
    expect(error.message).toBe('Task not found');
    expect(error.name).toBe('ApiError');
  });
});

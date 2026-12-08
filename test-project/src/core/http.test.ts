import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, GENERIC_ERROR_MESSAGE, NETWORK_ERROR_MESSAGE, apiRequest, messageFromBody } from './http.js';

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function stubFetch(answer: Response | Error) {
  const mock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit): Promise<Response> => {
    if (answer instanceof Error) throw answer;
    return answer;
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}

async function caught(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  return undefined;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('apiRequest', () => {
  it('GETs a same-origin /api path with credentials and parses the JSON answer', async () => {
    const mock = stubFetch(jsonResponse([{ title: 'Water the plants' }], 200));
    const result = await apiRequest<Array<{ title: string }>>('/api/tasks');
    expect(result).toEqual([{ title: 'Water the plants' }]);
    expect(mock).toHaveBeenCalledTimes(1);
    const [url, init] = mock.mock.calls[0];
    expect(url).toBe('/api/tasks');
    expect(init?.method).toBe('GET');
    expect(init?.credentials).toBe('include');
    expect(init?.body).toBeUndefined();
    expect(init?.headers).toEqual({ accept: 'application/json' });
  });

  it('sends a JSON body with its content type', async () => {
    const mock = stubFetch(jsonResponse({ title: 'Renew library books', done: false }, 201));
    const result = await apiRequest<{ title: string; done: boolean }>('/api/tasks', {
      method: 'POST',
      body: { title: 'Renew library books' },
    });
    expect(result.title).toBe('Renew library books');
    const [, init] = mock.mock.calls[0];
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe(JSON.stringify({ title: 'Renew library books' }));
    expect(init?.headers).toEqual({ accept: 'application/json', 'content-type': 'application/json' });
  });

  it('returns undefined on 204 No Content', async () => {
    stubFetch(new Response(null, { status: 204 }));
    const result = await apiRequest<undefined>('/api/tasks/abc', { method: 'DELETE' });
    expect(result).toBeUndefined();
  });

  it("throws ApiError with the status and the server's error string", async () => {
    stubFetch(jsonResponse({ error: "Task title can't be blank." }, 400));
    const error = await caught(apiRequest('/api/tasks', { method: 'POST', body: { title: '   ' } }));
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(400);
    expect((error as ApiError).message).toBe("Task title can't be blank.");
  });

  it('reads a nested { error: { message } } answer', async () => {
    stubFetch(jsonResponse({ error: { code: 'not_found', message: 'Task not found' } }, 404));
    const error = await caught(apiRequest('/api/tasks/missing', { method: 'PATCH', body: { done: true } }));
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(404);
    expect((error as ApiError).message).toBe('Task not found');
  });

  it('never shows a non-JSON error body', async () => {
    stubFetch(new Response('<html>Internal failure trace</html>', { status: 500 }));
    const error = await caught(apiRequest('/api/tasks'));
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(500);
    expect((error as ApiError).message).toBe(GENERIC_ERROR_MESSAGE);
  });

  it('throws ApiError with status 0 on a network failure', async () => {
    stubFetch(new TypeError('Failed to fetch'));
    const error = await caught(apiRequest('/api/tasks'));
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(0);
    expect((error as ApiError).message).toBe(NETWORK_ERROR_MESSAGE);
  });

  it('refuses a path outside /api', async () => {
    const mock = stubFetch(jsonResponse({}, 200));
    const error = await caught(apiRequest('https://example.org/api/tasks'));
    expect(error).toBeInstanceOf(TypeError);
    expect(mock).not.toHaveBeenCalled();
  });
});

describe('messageFromBody', () => {
  it('prefers the error string, then a nested message, then a top-level message', () => {
    expect(messageFromBody({ error: 'Bad title' })).toBe('Bad title');
    expect(messageFromBody({ error: { message: 'Nested words' } })).toBe('Nested words');
    expect(messageFromBody({ message: 'Top words' })).toBe('Top words');
  });

  it('falls back to the generic message', () => {
    expect(messageFromBody(undefined)).toBe(GENERIC_ERROR_MESSAGE);
    expect(messageFromBody('plain text')).toBe(GENERIC_ERROR_MESSAGE);
    expect(messageFromBody({ error: '' })).toBe(GENERIC_ERROR_MESSAGE);
  });
});

// src/core/http.ts
//
// The app's JSON client for its own same-origin `/api` endpoints. Every feature calls the server through
// apiRequest, so errors reach the UI in one shape: an ApiError carrying the HTTP status (0 when the server could not
// be reached) and a message that is safe to show a person.

/** The HTTP methods the app's API uses. */
export type ApiMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

/** What a call may carry besides its path. `body` is sent as JSON. */
export interface ApiRequestInit {
  method?: ApiMethod;
  body?: unknown;
  signal?: AbortSignal;
}

/** A failed API call: `status` is the HTTP status, or 0 when the request never got an answer. */
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/** What a person reads when the server could not be reached at all. */
export const NETWORK_ERROR_MESSAGE = "Couldn't reach the server. Please check your connection and try again.";

/** What a person reads when the server failed without saying why. */
export const GENERIC_ERROR_MESSAGE = 'Something went wrong. Please try again.';

/** The longest server message shown as is; anything longer is not a message meant for people. */
const MAX_MESSAGE_LENGTH = 300;

function usable(text: unknown): text is string {
  return typeof text === 'string' && text.trim() !== '' && text.length <= MAX_MESSAGE_LENGTH;
}

/**
 * The message a failed answer carries: the server's `{ error }` (a string, or an object with a `message`), else a
 * top-level `message`, else the generic message. A body that is not JSON is never shown.
 */
export function messageFromBody(body: unknown): string {
  if (typeof body === 'object' && body !== null) {
    const record = body as { error?: unknown; message?: unknown };
    if (usable(record.error)) return record.error.trim();
    if (typeof record.error === 'object' && record.error !== null) {
      const nested = (record.error as { message?: unknown }).message;
      if (usable(nested)) return nested.trim();
    }
    if (usable(record.message)) return record.message.trim();
  }
  return GENERIC_ERROR_MESSAGE;
}

function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

function isApiPath(path: string): boolean {
  return path === '/api' || path.startsWith('/api/') || path.startsWith('/api?');
}

/** The answer's body: parsed JSON, undefined when empty, or the raw text when it is not JSON. */
async function readBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (text.trim() === '') return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

/**
 * Calls one of the app's `/api` endpoints and returns its JSON answer (undefined for 204 No Content).
 * Throws ApiError for a non-2xx answer (with the server's message) and for a network failure (status 0).
 */
export async function apiRequest<T>(path: string, init?: ApiRequestInit): Promise<T> {
  if (!isApiPath(path)) {
    throw new TypeError(`apiRequest only calls this app's /api endpoints, not "${path}".`);
  }
  const options: ApiRequestInit = init ?? {};
  const headers: Record<string, string> = { accept: 'application/json' };
  const request: RequestInit = { method: options.method ?? 'GET', headers, credentials: 'include' };
  if (options.body !== undefined) {
    headers['content-type'] = 'application/json';
    request.body = JSON.stringify(options.body);
  }
  if (options.signal !== undefined) request.signal = options.signal;

  let res: Response;
  try {
    res = await fetch(path, request);
  } catch (error: unknown) {
    if (isAbort(error)) throw error;
    throw new ApiError(0, NETWORK_ERROR_MESSAGE);
  }

  if (res.status === 204) return undefined as T;

  let body: unknown;
  try {
    body = await readBody(res);
  } catch (error: unknown) {
    if (isAbort(error)) throw error;
    if (!res.ok) throw new ApiError(res.status, GENERIC_ERROR_MESSAGE);
    throw new ApiError(0, NETWORK_ERROR_MESSAGE);
  }

  if (!res.ok) throw new ApiError(res.status, messageFromBody(body));
  return body as T;
}

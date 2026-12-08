// src/core/http.ts
//
// The app's one JSON client for its own same-origin /api routes. Every UI lane calls apiRequest; a failure always
// arrives as an ApiError carrying the HTTP status, a code (the server's ApiErrorBody code when it sent one) and a
// message a person can read.
import type { ApiErrorBody } from '../models/api-error.js';

export type ApiMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

export interface ApiRequestOptions {
  method?: ApiMethod;
  body?: unknown;
}

/** The request never reached the server (offline, DNS, connection dropped). Status is 0. */
export const NETWORK_ERROR_CODE = 'network_error';
/** The server answered with a status outside 2xx and no ApiErrorBody. */
export const HTTP_ERROR_CODE = 'http_error';
/** The server answered 2xx with a body that is not JSON. */
export const UNEXPECTED_RESPONSE_CODE = 'unexpected_response';
/** The path was not a same-origin path of this app. */
export const INVALID_PATH_CODE = 'invalid_path';

export const NETWORK_ERROR_MESSAGE = 'Could not reach the server. The change was not saved.';
export const HTTP_ERROR_MESSAGE = 'The server could not complete the request. The change was not saved.';
export const UNEXPECTED_RESPONSE_MESSAGE = 'The server sent an answer the app could not read.';
export const INVALID_PATH_MESSAGE = 'The app tried to call an address outside its own API.';

/** A failed API call: the HTTP status (0 when the server was not reached), a code and a readable message. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

const API_ERROR_CODES: ReadonlySet<string> = new Set(['validation_failed', 'not_found', 'internal_error']);

/** Whether a parsed response body is the API's error body. */
export function isApiErrorBody(value: unknown): value is ApiErrorBody {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as { error?: unknown; message?: unknown };
  return (
    typeof candidate.error === 'string' &&
    API_ERROR_CODES.has(candidate.error) &&
    typeof candidate.message === 'string'
  );
}

type ParsedBody = { ok: true; value: unknown } | { ok: false };

function parseJson(text: string): ParsedBody {
  try {
    const value: unknown = JSON.parse(text);
    return { ok: true, value };
  } catch {
    return { ok: false };
  }
}

function isSameOriginPath(path: string): boolean {
  return path.startsWith('/') && !path.startsWith('//') && !path.startsWith('/\\');
}

/**
 * Call one of this app's own API routes and return its JSON answer.
 * Resolves undefined for 204 (and any empty body); throws ApiError for anything that is not a 2xx answer.
 */
export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  if (!isSameOriginPath(path)) {
    throw new ApiError(0, INVALID_PATH_CODE, INVALID_PATH_MESSAGE);
  }
  const method: ApiMethod = options.method ?? 'GET';
  const headers: Record<string, string> = { accept: 'application/json' };
  const init: RequestInit = { method, credentials: 'include', headers };
  if (options.body !== undefined) {
    headers['content-type'] = 'application/json';
    init.body = JSON.stringify(options.body);
  }

  let response: Response;
  let text: string;
  try {
    response = await fetch(path, init);
    text = response.status === 204 ? '' : await response.text();
  } catch {
    throw new ApiError(0, NETWORK_ERROR_CODE, NETWORK_ERROR_MESSAGE);
  }

  if (!response.ok) {
    const parsed = text.trim() === '' ? { ok: false as const } : parseJson(text);
    if (parsed.ok && isApiErrorBody(parsed.value)) {
      throw new ApiError(response.status, parsed.value.error, parsed.value.message);
    }
    throw new ApiError(response.status, HTTP_ERROR_CODE, HTTP_ERROR_MESSAGE);
  }

  if (response.status === 204 || text.trim() === '') {
    return undefined as T;
  }
  const parsed = parseJson(text);
  if (!parsed.ok) {
    throw new ApiError(response.status, UNEXPECTED_RESPONSE_CODE, UNEXPECTED_RESPONSE_MESSAGE);
  }
  return parsed.value as T;
}

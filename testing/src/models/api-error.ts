// src/models/api-error.ts
//
// The JSON body every API route answers with when a request fails.

export type ApiErrorCode = 'validation_failed' | 'not_found' | 'internal_error';

export interface ApiErrorBody {
  error: 'validation_failed' | 'not_found' | 'internal_error';
  message: string;
}

/** Build an ApiErrorBody. */
export function apiError(error: ApiErrorCode, message: string): ApiErrorBody {
  return { error, message };
}

// src/models/api-error.ts
//
// The JSON body every API route answers with when a request fails.
/** Build an ApiErrorBody. */
export function apiError(error, message) {
    return { error, message };
}

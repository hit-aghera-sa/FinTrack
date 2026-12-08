// src/models/todo.ts
//
// The shared todo record (as the API sends it) and the inputs that change it.

/** A todo as the API and the UI see it. Timestamps are ISO 8601 strings. */
export interface Todo {
  id: string;
  title: string;
  done: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Body of POST /api/todos. */
export interface CreateTodoInput {
  title: string;
}

/** Body of the rename request. */
export interface RenameTodoInput {
  title: string;
}

/** Body of the done toggle request. */
export interface SetTodoDoneInput {
  done: boolean;
}

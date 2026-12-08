// src/engine/auth-forms.ts: the ENGINE-OWNED wiring of the sign-in and sign-up forms (VowWorks sign-in kernel).
// GENERATED from access-contract.json and FIXED: every write to it is refused (OR-02, owner 29 Nov 2026).
//
// The approved forms' fields, by name, as the contract bound them at seed time. A screen's behaviour hands its form
// values here (act(action, input) => submitSignIn(input.values ?? {})) and returns what comes back.
import { redirectAfterSignIn, sessionStore } from './session';

export const SIGN_IN_FIELDS = {"email":"email","password":"password","confirm":null,"name":null} as const;
export const SIGN_UP_FIELDS = {"email":"email","password":"password","confirm":null,"name":null} as const;

/** What a form gives back to its screen (the screen kit's ScreenActResult). */
export interface FormOutcome {
  readonly goto?: string;
  readonly error?: string;
  readonly fieldErrors?: Readonly<Record<string, string>>;
}

type Values = Readonly<Record<string, unknown>>;

function text(values: Values, name: string | null): string {
  if (name === null) return '';
  const value = values[name];
  return typeof value === 'string' ? value : '';
}

/** The sign-in form: the email and password the visitor typed, sent to the kernel. */
export async function submitSignIn(values: Values): Promise<FormOutcome> {
  const email = text(values, SIGN_IN_FIELDS.email).trim();
  const password = text(values, SIGN_IN_FIELDS.password);
  const fieldErrors: Record<string, string> = {};
  if (email === '') fieldErrors[SIGN_IN_FIELDS.email] = 'Enter your email address.';
  if (password === '') fieldErrors[SIGN_IN_FIELDS.password] = 'Enter your password.';
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };
  const result = await sessionStore.signIn(email, password);
  return result.ok ? { goto: redirectAfterSignIn() } : { error: result.message };
}

/** The sign-up form: every field it has, sent to the kernel, which creates the account and signs it in. */
export async function submitSignUp(values: Values): Promise<FormOutcome> {
  const email = text(values, SIGN_UP_FIELDS.email).trim();
  const password = text(values, SIGN_UP_FIELDS.password);
  const fieldErrors: Record<string, string> = {};
  if (email === '') fieldErrors[SIGN_UP_FIELDS.email] = 'Enter your email address.';
  if (password.length < 8) fieldErrors[SIGN_UP_FIELDS.password] = 'The password needs at least 8 characters.';
  if (SIGN_UP_FIELDS.confirm !== null && text(values, SIGN_UP_FIELDS.confirm) !== password) fieldErrors[SIGN_UP_FIELDS.confirm] = 'The passwords do not match.';
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };
  const payload: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(values)) {
    if (key === SIGN_UP_FIELDS.email || key === SIGN_UP_FIELDS.password || key === SIGN_UP_FIELDS.confirm || key === SIGN_UP_FIELDS.name) continue;
    payload[key] = value;
  }
  payload.email = email;
  payload.password = password;
  if (SIGN_UP_FIELDS.confirm !== null) payload.confirmPassword = text(values, SIGN_UP_FIELDS.confirm);
  if (SIGN_UP_FIELDS.name !== null) payload.name = text(values, SIGN_UP_FIELDS.name).trim();
  const result = await sessionStore.signUp(payload);
  return result.ok ? { goto: redirectAfterSignIn() } : { error: result.message };
}

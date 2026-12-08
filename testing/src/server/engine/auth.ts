// src/server/engine/auth.ts: the ENGINE-OWNED sign-in kernel (VowWorks). GENERATED from access-contract.json and
// FIXED: every write to it is refused (OR-02, owner 29 Nov 2026). Never write your own sign-in, session, token, cookie
// or password code: use this.
//
//   import { requireSession, requireRole, createAccount, setAccountPassword, registerSessionDetails } from '../engine/auth.js';
//   const account = await requireSession(request);                    // 401 AuthError unless signed in
//   const staff = await requireRole(request, ['Administrator']);      // 403 AuthError unless one of the roles
//   const made = await createAccount({ email, password, roles: ['Trainer'], name, profile: {} }); // staff creating an account
//   await setAccountPassword(account.id, newPassword);                // a password change (hashed here)
//   const { inviteToken } = await inviteAccount({ email, roles: ['Staff'], name }); // accounts by invitation: send the
//   //   link <sign-up page>#invite=<inviteToken>; reissueInvite(account.id) makes a new link, invitationPending(id) asks
//   registerSessionDetails(async (account) => ({ member: await memberOf(account.id) })); // more on the session answer
//
// Accounts are kept in src/db/account-store.ts (the data layer's). The server registers this kernel before every feature.
import { createHash, createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import { createStoredAccount, findAccountByEmail, findAccountById, updatePasswordHash } from '../../db/account-store.js';
import type { StoredAccount } from '../../db/account-store.js';

/** The sign-in this app declared at planning (access-contract.json). */
export const AUTH_CONTRACT: {
  readonly loginPath: string;
  readonly logoutPath: string;
  readonly sessionPath: string;
  readonly signupPath: string | null;
  readonly signupRole: string | null;
  /** Accounts by invitation: sign-up admits only a person the app invited (inviteAccount), once, with the link's token. */
  readonly invitations: boolean;
  readonly adminRole: string;
  readonly roles: readonly string[];
  readonly qaAccountPath: string;
} = {
  "loginPath": "/api/auth/login",
  "logoutPath": "/api/auth/logout",
  "sessionPath": "/api/auth/me",
  "signupPath": null,
  "signupRole": null,
  "invitations": false,
  "adminRole": "Administrator",
  "roles": [
    "Administrator"
  ],
  "qaAccountPath": "/api/auth/qa-account"
};

/** A refused request. Fastify answers it with its statusCode; the body is { error: { code, message } }. */
export class AuthError extends Error {
  readonly statusCode: 400 | 401 | 403 | 409 | 422 | 503;
  readonly code: string;
  constructor(statusCode: 400 | 401 | 403 | 409 | 422 | 503, code: string, message: string) {
    super(message);
    this.name = 'AuthError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

/** The signed-in account, as every feature sees it. */
export interface SessionAccount {
  readonly id: string;
  readonly email: string;
  readonly name: string | null;
  readonly roles: readonly string[];
  /** The first role (most apps give each account one). */
  readonly role: string | null;
}

/** A new account a staff screen creates. */
export interface NewAccount {
  readonly email: string;
  readonly password: string;
  readonly roles: readonly string[];
  readonly name?: string | null;
  readonly profile?: Readonly<Record<string, unknown>>;
}

const SESSION_COOKIE = 'app_session';
const SESSION_TTL_SECONDS = 7 * 24 * 3600;
const MIN_SECRET_LENGTH = 32;
const MIN_PASSWORD_LENGTH = 8;
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONFIRM_KEYS = ['confirmPassword', 'passwordConfirmation', 'password_confirmation', 'confirm_password', 'confirm', 'passwordConfirm'];

function secret(): string {
  const value = process.env.APP_SESSION_SECRET;
  if (typeof value !== 'string' || value.length < MIN_SECRET_LENGTH) {
    throw new AuthError(503, 'session_secret_missing', 'APP_SESSION_SECRET is missing or shorter than 32 characters. The platform sets it; there is no fallback.');
  }
  return value;
}

function scrypt(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, KEY_LENGTH, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P }, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

/** A password, hashed for storing: scrypt with a fresh salt. */
async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt);
  return ['scrypt', SCRYPT_N, SCRYPT_R, SCRYPT_P, salt.toString('base64'), key.toString('base64')].join('$');
}

/** Whether a password matches a stored hash, in constant time. A hash this kernel did not write never matches. */
async function passwordMatches(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt' || Number(parts[1]) !== SCRYPT_N || Number(parts[2]) !== SCRYPT_R || Number(parts[3]) !== SCRYPT_P) return false;
  const salt = Buffer.from(parts[4] ?? '', 'base64');
  const expected = Buffer.from(parts[5] ?? '', 'base64');
  if (salt.length === 0 || expected.length !== KEY_LENGTH) return false;
  const key = await scrypt(password, salt);
  return timingSafeEqual(key, expected);
}

/** A hash to compare against when the email is unknown, so a miss takes as long as a wrong password. */
let decoyHash: Promise<string> | null = null;

function normaliseEmail(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

// One rule for "the same role" (access-contract.ts roleKey): case, spaces, underscores and hyphens do not count.
function roleKey(name: string): string {
  return name.trim().toLowerCase().replace(/[\s_-]+/g, ' ').trim();
}

function sameRole(a: string, b: string): boolean {
  return roleKey(a) === roleKey(b);
}

/**
 * Whether the data layer says the account is deactivated (`active: false`). Read without the store's own type: the
 * store file is the data lane's, and a lane's StoredAccount that does not declare `active` must still compile here
 * (replay on the three real apps, 1 Dec 2026: no lane-written store declares it, and every app failed to compile).
 */
function deactivated(stored: StoredAccount): boolean {
  return (stored as unknown as { readonly active?: unknown }).active === false;
}

function toSession(stored: StoredAccount): SessionAccount {
  // Every role in the CONTRACT'S spelling, whatever the account store kept (a data layer often stores an enum in lower
  // case): the session answer, QA's checks and every screen read the one spelling the contract names (s-029, 30 Nov 2026).
  const roles = stored.roles.map((held) => AUTH_CONTRACT.roles.find((role) => sameRole(role, held)) ?? held);
  return { id: stored.id, email: stored.email, name: stored.name, roles, role: roles[0] ?? null };
}

function sign(payload: string): string {
  return createHmac('sha256', secret()).update(payload).digest('base64url');
}

/** The session token: the account id and the expiry, signed. Roles are read from the account store on every request. */
function issueToken(accountId: string): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const body = `v1.${Buffer.from(accountId, 'utf8').toString('base64url')}.${exp}`;
  return `${body}.${sign(body)}`;
}

function accountIdOf(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') return null;
  const body = parts.slice(0, 3).join('.');
  // The signature exactly as written, never decoded first: a base64url decode ignores the unused bits of the last
  // character, so a cookie differing only there would decode to the right bytes and be accepted.
  const given = Buffer.from(parts[3] ?? '', 'utf8');
  const expected = Buffer.from(sign(body), 'utf8');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const exp = Number(parts[2]);
  if (!Number.isSafeInteger(exp) || exp < Math.floor(Date.now() / 1000)) return null;
  const id = Buffer.from(parts[1] ?? '', 'base64url').toString('utf8');
  return id === '' ? null : id;
}

function cookieOf(request: FastifyRequest): string | null {
  const header = request.headers.cookie;
  if (typeof header !== 'string') return null;
  for (const part of header.split(';')) {
    const at = part.indexOf('=');
    if (at < 0) continue;
    if (part.slice(0, at).trim() === SESSION_COOKIE) return decodeURIComponent(part.slice(at + 1).trim());
  }
  return null;
}

function isHttps(request: FastifyRequest): boolean {
  return request.protocol === 'https';
}

function setSessionCookie(request: FastifyRequest, reply: FastifyReply, token: string | null): void {
  const attributes = ['Path=/', 'HttpOnly', 'SameSite=Lax', token === null ? 'Max-Age=0' : `Max-Age=${SESSION_TTL_SECONDS}`];
  if (isHttps(request)) attributes.push('Secure');
  void reply.header('set-cookie', `${SESSION_COOKIE}=${token === null ? '' : encodeURIComponent(token)}; ${attributes.join('; ')}`);
}

function isApi(request: FastifyRequest): boolean {
  const path = (request.raw.url ?? '/').split('?')[0] ?? '/';
  return path === '/api' || path.startsWith('/api/');
}

/**
 * A browser write from another site is refused. Published apps share one parent domain, so a sibling app is
 * "same-site" and SameSite=Lax does not stop it: only "same-origin" (or no browser at all) may write.
 */
function crossSiteWrite(request: FastifyRequest): boolean {
  if (request.method === 'GET' || request.method === 'HEAD' || request.method === 'OPTIONS') return false;
  const site = request.headers['sec-fetch-site'];
  if (site === 'cross-site' || site === 'same-site') return true;
  if (typeof site === 'string') return false;
  const origin = request.headers.origin;
  if (typeof origin !== 'string' || origin === '' || origin === 'null') return false;
  try {
    const from = new URL(origin).host;
    const forwarded = request.headers['x-forwarded-host'];
    const hosts = [request.host, typeof forwarded === 'string' ? forwarded.split(',')[0]?.trim() : undefined];
    return !hosts.some((h) => h !== undefined && h === from);
  } catch {
    return true;
  }
}

/** The signed-in account, or null. */
export async function sessionOf(request: FastifyRequest): Promise<SessionAccount | null> {
  const token = cookieOf(request);
  if (token === null) return null;
  const id = accountIdOf(token);
  if (id === null) return null;
  const stored = await findAccountById(id);
  // A deactivated account's session ends at once: it is no longer signed in anywhere.
  return stored === null || deactivated(stored) ? null : toSession(stored);
}

/** The signed-in account; a 401 AuthError when there is none. */
export async function requireSession(request: FastifyRequest): Promise<SessionAccount> {
  const account = await sessionOf(request);
  if (account === null) throw new AuthError(401, 'unauthenticated', 'Sign in to continue.');
  return account;
}

/** The signed-in account holding one of `roles`; 401 when signed out, 403 when it holds none of them. */
export async function requireRole(request: FastifyRequest, roles: readonly string[]): Promise<SessionAccount> {
  const account = await requireSession(request);
  if (!account.roles.some((held) => roles.some((role) => sameRole(held, role)))) {
    throw new AuthError(403, 'forbidden', 'You do not have access to this.');
  }
  return account;
}

/** Whether an account holds a role. */
export function hasRole(account: SessionAccount, role: string): boolean {
  return account.roles.some((held) => sameRole(held, role));
}

function checkPassword(password: unknown): string {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    throw new AuthError(422, 'invalid_password', `The password needs at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  return password;
}

function checkRoles(roles: readonly string[]): string[] {
  const known = roles.map((r) => AUTH_CONTRACT.roles.find((c) => sameRole(c, r)));
  if (roles.length === 0 || known.some((r) => r === undefined)) {
    throw new AuthError(422, 'invalid_role', `An account's roles are among: ${AUTH_CONTRACT.roles.join(', ')}.`);
  }
  return known as string[];
}

/** A new account (staff creating one, or a sign-up): the password hashed here. 409 when the email is taken. */
export async function createAccount(input: NewAccount): Promise<SessionAccount> {
  const email = normaliseEmail(input.email);
  if (!EMAIL.test(email)) throw new AuthError(422, 'invalid_email', 'Enter a valid email address.');
  const password = checkPassword(input.password);
  const roles = checkRoles(input.roles);
  if ((await findAccountByEmail(email)) !== null) throw new AuthError(409, 'email_taken', 'An account with this email already exists.');
  const stored = await createStoredAccount({ email, passwordHash: await hashPassword(password), roles, name: input.name ?? null, profile: input.profile ?? {} });
  return toSession(stored);
}

/** A new password for an account (hashed here). */
export async function setAccountPassword(accountId: string, password: string): Promise<void> {
  await updatePasswordHash(accountId, await hashPassword(checkPassword(password)));
}

/** Whether `password` is the account's current password (a change-password screen asks for it). */
export async function verifyAccountPassword(accountId: string, password: string): Promise<boolean> {
  const stored = await findAccountById(accountId);
  return stored !== null && typeof password === 'string' && (await passwordMatches(password, stored.passwordHash));
}

// ── Accounts by invitation (RCA #8, 4 Dec 2026) ──────────────────────────────────────────────────────────────────────
// An invited account is kept with no password: its stored hash is an invite marker holding only the SHA-256 of a
// 256-bit token, which never matches a password (passwordMatches reads scrypt hashes only). The person creates their
// password at the sign-up page with the token from their link; the marker is then replaced, so the link works once.

const INVITE_PREFIX = 'invite$';
const INVITATION_REFUSED = 'Use the invitation link from your email, or ask your admin to send it again.';
const INVITE_KEYS = ['invite', 'inviteToken', 'invite_token'];
/** Accounts whose invitation is being redeemed or re-sent in this process: one at a time each (review, 4 Dec 2026). */
const inviteBusy = new Set<string>();

/** Run `fn` holding the account's invitation lock; a second caller meanwhile is refused as `busy`. */
async function withInviteLock<T>(accountId: string, busy: () => never, fn: () => Promise<T>): Promise<T> {
  if (inviteBusy.has(accountId)) busy();
  inviteBusy.add(accountId);
  try {
    return await fn();
  } finally {
    inviteBusy.delete(accountId);
  }
}

function inviteMarkerOf(token: string): string {
  return INVITE_PREFIX + createHash('sha256').update(token, 'utf8').digest('base64');
}

function isPendingInvite(passwordHash: string): boolean {
  return typeof passwordHash === 'string' && passwordHash.startsWith(INVITE_PREFIX);
}

/** Whether a token is this pending invitation's, in constant time. */
function inviteMatches(token: unknown, passwordHash: string): boolean {
  if (typeof token !== 'string' || token === '' || !isPendingInvite(passwordHash)) return false;
  const expected = Buffer.from(passwordHash.slice(INVITE_PREFIX.length), 'base64');
  const given = createHash('sha256').update(token, 'utf8').digest();
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** A new invitation token: 256 random bits, safe in a URL. Only its SHA-256 is ever stored. */
function newInviteToken(): string {
  return randomBytes(32).toString('base64url');
}

/** A person a staff screen invites (accounts by invitation). */
export interface NewInvitedAccount {
  readonly email: string;
  readonly roles: readonly string[];
  readonly name?: string | null;
  readonly profile?: Readonly<Record<string, unknown>>;
}

/**
 * Invite a person: their account is kept with no password and these roles, and the token for their link is returned
 * (send <sign-up page>?invite=<token>). They cannot sign in until they create a password there with it. 409 when the
 * email is taken.
 */
export async function inviteAccount(input: NewInvitedAccount): Promise<{ account: SessionAccount; inviteToken: string }> {
  if (AUTH_CONTRACT.signupPath === null || !AUTH_CONTRACT.invitations) {
    // No sign-up address accepts invitations here: a link would lead nowhere (review, 4 Dec 2026).
    throw new AuthError(409, 'invitations_off', 'This app has no sign-up page that accepts invitations: create the account with a password instead.');
  }
  const email = normaliseEmail(input.email);
  if (!EMAIL.test(email)) throw new AuthError(422, 'invalid_email', 'Enter a valid email address.');
  const roles = checkRoles(input.roles);
  if ((await findAccountByEmail(email)) !== null) throw new AuthError(409, 'email_taken', 'An account with this email already exists.');
  const inviteToken = newInviteToken();
  const stored = await createStoredAccount({ email, passwordHash: inviteMarkerOf(inviteToken), roles, name: input.name ?? null, profile: input.profile ?? {} });
  return { account: toSession(stored), inviteToken };
}

/** A new invitation link for a person who has not created their password yet; the old link stops working. */
export async function reissueInvite(accountId: string): Promise<{ inviteToken: string }> {
  const used = (): never => {
    throw new AuthError(409, 'invitation_used', 'This person has already created their password.');
  };
  return withInviteLock(accountId, used, async () => {
    const stored = await findAccountById(accountId);
    if (stored === null || !isPendingInvite(stored.passwordHash)) used();
    const inviteToken = newInviteToken();
    // Re-read just before the write: the person may have just created their password (never overwrite it).
    const now = await findAccountById(accountId);
    if (now === null || !isPendingInvite(now.passwordHash)) used();
    await updatePasswordHash(accountId, inviteMarkerOf(inviteToken));
    return { inviteToken };
  });
}

/** Whether an invited person has yet to create their password (a staff screen shows the invitation status). */
export async function invitationPending(accountId: string): Promise<boolean> {
  const stored = await findAccountById(accountId);
  return stored !== null && isPendingInvite(stored.passwordHash);
}

type SessionDetails = (account: SessionAccount) => Promise<Readonly<Record<string, unknown>>>;
const details: SessionDetails[] = [];

/** Adds fields to the session answer (the signed-in member, the linked record). Never replaces `user`. */
export function registerSessionDetails(fn: SessionDetails): void {
  details.push(fn);
}

async function sessionAnswer(account: SessionAccount): Promise<Record<string, unknown>> {
  const extra: Record<string, unknown> = {};
  for (const fn of details) Object.assign(extra, await fn(account));
  return { ...extra, user: account };
}

let firstAdmin: Promise<void> | null = null;

/**
 * The first administrator, from APP_INITIAL_ADMIN_EMAIL and APP_INITIAL_ADMIN_PASSWORD: created when no account has
 * that email. Never another name, never a literal. Retried on the next request when it failed.
 */
export function ensureFirstAdmin(): Promise<void> {
  const email = normaliseEmail(process.env.APP_INITIAL_ADMIN_EMAIL);
  const password = process.env.APP_INITIAL_ADMIN_PASSWORD ?? '';
  if (email === '' || password === '') return Promise.resolve();
  firstAdmin ??= (async () => {
    if ((await findAccountByEmail(email)) !== null) return;
    await createStoredAccount({ email, passwordHash: await hashPassword(password), roles: [AUTH_CONTRACT.adminRole], name: null, profile: {} });
  })().catch((err: unknown) => {
    firstAdmin = null;
    throw err;
  });
  return firstAdmin;
}

function body(request: FastifyRequest): Record<string, unknown> {
  const b = request.body;
  return typeof b === 'object' && b !== null && !Array.isArray(b) ? (b as Record<string, unknown>) : {};
}

function refuse(reply: FastifyReply, err: unknown): FastifyReply {
  if (err instanceof AuthError) return reply.code(err.statusCode).send({ error: { code: err.code, message: err.message } });
  const message = err instanceof Error ? err.message : String(err);
  if (/account store/i.test(message)) return reply.code(503).send({ error: { code: 'account_store_not_built', message } });
  reply.log.error(`sign-in kernel: ${message}`);
  return reply.code(500).send({ error: { code: 'internal_error', message: 'Something went wrong. Try again shortly.' } });
}

/** The kernel on the server: the hooks and the sign-in, sign-out, session and sign-up endpoints. */
export async function registerAuthKernel(app: FastifyInstance): Promise<void> {
  app.addHook('onRequest', async (request, reply) => {
    if (isApi(request) && crossSiteWrite(request)) {
      return reply.code(403).send({ error: { code: 'cross_site_write', message: 'This request came from another site.' } });
    }
    return undefined;
  });
  app.addHook('onReady', async () => {
    await ensureFirstAdmin().catch((err: unknown) => app.log.error(`The first administrator was not created: ${err instanceof Error ? err.message : String(err)}`));
  });

  app.post(AUTH_CONTRACT.loginPath, async (request, reply) => {
    try {
      // Never blocks a sign-in: a first administrator the store cannot create (one the app deactivated, whose email the
      // store hides) is logged, and every other account still signs in.
      await ensureFirstAdmin().catch((err: unknown) => request.log.error(`The first administrator was not created: ${err instanceof Error ? err.message : String(err)}`));
      const { email, password } = body(request);
      const stored = await findAccountByEmail(normaliseEmail(email));
      decoyHash ??= hashPassword(randomBytes(16).toString('hex'));
      // A pending invitation has no password: it costs the decoy's scrypt too, so its timing says nothing (review, 4 Dec).
      const hash = stored === null || isPendingInvite(stored.passwordHash) ? await decoyHash : stored.passwordHash;
      const ok = typeof password === 'string' && password !== '' && (await passwordMatches(password, hash));
      if (stored === null || !ok) throw new AuthError(401, 'invalid_credentials', 'Invalid email or password.');
      // Said only after the right password, so it tells nobody else whether the account exists.
      if (deactivated(stored)) throw new AuthError(403, 'account_deactivated', 'This account has been deactivated.');
      setSessionCookie(request, reply, issueToken(stored.id));
      return reply.code(200).send(await sessionAnswer(toSession(stored)));
    } catch (err) {
      return refuse(reply, err);
    }
  });

  app.post(AUTH_CONTRACT.logoutPath, async (request, reply) => {
    setSessionCookie(request, reply, null);
    return reply.code(200).send({ signedOut: true });
  });

  app.get(AUTH_CONTRACT.sessionPath, async (request, reply) => {
    try {
      const account = await requireSession(request);
      return reply.code(200).send(await sessionAnswer(account));
    } catch (err) {
      return refuse(reply, err);
    }
  });

  // QA only (APP_TRUSTED_TEST_CLIENT=1, never set at placement): the first administrator, from this machine, gets a test
  // account of any role, so the engine's checks can sign in as every role. Its password is the first administrator's.
  if (process.env.APP_TRUSTED_TEST_CLIENT === '1') {
    app.post(AUTH_CONTRACT.qaAccountPath, async (request, reply) => {
      try {
        const peer = request.socket.remoteAddress ?? '';
        if (peer !== '127.0.0.1' && peer !== '::1' && peer !== '::ffff:127.0.0.1') throw new AuthError(403, 'forbidden', 'Only from this machine.');
        await requireRole(request, [AUTH_CONTRACT.adminRole]);
        const role = AUTH_CONTRACT.roles.find((r) => typeof body(request).role === 'string' && sameRole(r, body(request).role as string));
        if (role === undefined) throw new AuthError(422, 'invalid_role', `A role among: ${AUTH_CONTRACT.roles.join(', ')}.`);
        const admin = normaliseEmail(process.env.APP_INITIAL_ADMIN_EMAIL);
        const slug = role.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'role';
        const email = `qa.${slug}@${admin.split('@')[1] ?? 'qa.test'}`;
        if ((await findAccountByEmail(email)) === null) {
          await createAccount({ email, password: process.env.APP_INITIAL_ADMIN_PASSWORD ?? '', roles: [role], name: `QA ${role}` });
        }
        return reply.code(200).send({ email, role });
      } catch (err) {
        return refuse(reply, err);
      }
    });
  }

  if (AUTH_CONTRACT.signupPath !== null) {
    app.post(AUTH_CONTRACT.signupPath, async (request, reply) => {
      try {
        const fields = body(request);
        const { email, password, name, ...rest } = fields;
        const confirmKey = CONFIRM_KEYS.find((k) => k in fields);
        if (confirmKey !== undefined && fields[confirmKey] !== password) {
          throw new AuthError(422, 'password_mismatch', 'The passwords do not match.');
        }
        const profile: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(rest)) if (!CONFIRM_KEYS.includes(k) && !INVITE_KEYS.includes(k)) profile[k] = v;
        if (AUTH_CONTRACT.invitations) {
          // Accounts by invitation: only the invited person, with their link's token, once. Every other request is refused
          // alike (unknown email, wrong or missing token, a password already made), so nothing says which emails exist.
          const invited = await findAccountByEmail(normaliseEmail(email));
          const token = INVITE_KEYS.map((k) => fields[k]).find((v) => typeof v === 'string' && v !== '');
          const refused = (): never => {
            throw new AuthError(403, 'invitation_required', INVITATION_REFUSED);
          };
          if (invited === null || deactivated(invited) || !inviteMatches(token, invited.passwordHash)) refused();
          // One redemption at a time, and the token checked again just before the write: a link works ONCE, even when
          // two requests carry it at the same moment (review, 4 Dec 2026).
          await withInviteLock(invited!.id, refused, async () => {
            const hash = await hashPassword(checkPassword(password));
            const now = await findAccountById(invited!.id);
            if (now === null || deactivated(now) || !inviteMatches(token, now.passwordHash)) refused();
            await updatePasswordHash(invited!.id, hash);
          });
          const made = await findAccountById(invited!.id);
          if (made === null) throw new Error('the account store did not keep the invited account');
          setSessionCookie(request, reply, issueToken(made.id));
          return reply.code(201).send(await sessionAnswer(toSession(made)));
        }
        if (AUTH_CONTRACT.signupRole === null) throw new AuthError(403, 'sign_up_closed', 'Accounts are created by staff.');
        const account = await createAccount({
          email: typeof email === 'string' ? email : '',
          password: typeof password === 'string' ? password : '',
          roles: [AUTH_CONTRACT.signupRole],
          name: typeof name === 'string' && name.trim() !== '' ? name.trim() : null,
          profile,
        });
        const stored = await findAccountById(account.id);
        if (stored === null) throw new Error('the account store did not keep the new account');
        setSessionCookie(request, reply, issueToken(stored.id));
        return reply.code(201).send(await sessionAnswer(account));
      } catch (err) {
        return refuse(reply, err);
      }
    });
  }
}

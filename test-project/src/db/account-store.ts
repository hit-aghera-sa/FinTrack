// src/db/account-store.ts
//
// SEEDED by the engine. The SHAPE is fixed and the BODY is yours (the data layer's lane).
//
// The engine-owned sign-in kernel (src/server/engine/auth.ts) keeps its accounts here: keep them in the app's own
// account table (with Prisma: a model with a unique email, a passwordHash string, the role or roles, a name, and
// whatever the brief adds; the sign-up form's other fields arrive in `profile`). Store exactly what you are handed:
// never hash, compare or check a password here, never issue a session or set a cookie (the kernel does), and never
// rename these exports or change their parameters. Emails arrive trimmed and lower case.

import type { Prisma } from '@prisma/client';
import { getPrismaClient } from './client.js';

export interface StoredAccount {
  readonly id: string;
  readonly email: string;
  /** The kernel's hash, stored as it is given. */
  readonly passwordHash: string;
  /** The account's roles, by the brief's names (most apps give an account one). */
  readonly roles: readonly string[];
  readonly name: string | null;
  /**
   * False for an account the app deactivated: keep it in the table and return it with active false (never delete it).
   * The kernel then refuses its sign-in and ends its sessions. Left out: the account is active.
   */
  readonly active?: boolean;
}

export interface NewStoredAccount {
  readonly email: string;
  readonly passwordHash: string;
  readonly roles: readonly string[];
  readonly name: string | null;
  /** The sign-up form's other fields (a phone number, a date of birth), or what a staff screen passed. */
  readonly profile: Readonly<Record<string, unknown>>;
}

/** Thrown until the store is built: the kernel answers 503 and names this file. */
export class AccountStoreNotBuilt extends Error {
  constructor() {
    super('The account store (src/db/account-store.ts) is not built yet: keep accounts in the app\'s account table.');
    this.name = 'AccountStoreNotBuilt';
  }
}

interface AccountRow {
  id: string;
  email: string;
  passwordHash: string;
  roles: string[];
  name: string | null;
  active: boolean;
}

function toStoredAccount(row: AccountRow): StoredAccount {
  return {
    id: row.id,
    email: row.email,
    passwordHash: row.passwordHash,
    roles: [...row.roles],
    name: row.name,
    active: row.active,
  };
}

/** The account with this email, or null. */
export async function findAccountByEmail(email: string): Promise<StoredAccount | null> {
  if (email === '') return null;
  const row = await getPrismaClient().account.findUnique({ where: { email } });
  return row === null ? null : toStoredAccount(row);
}

/** The account with this id, or null. */
export async function findAccountById(id: string): Promise<StoredAccount | null> {
  if (id === '') return null;
  const row = await getPrismaClient().account.findUnique({ where: { id } });
  return row === null ? null : toStoredAccount(row);
}

/** Keep a new account and return it as stored. */
export async function createStoredAccount(input: NewStoredAccount): Promise<StoredAccount> {
  const row = await getPrismaClient().account.create({
    data: {
      email: input.email,
      passwordHash: input.passwordHash,
      roles: [...input.roles],
      name: input.name,
      profile: JSON.parse(JSON.stringify(input.profile ?? {})) as Prisma.InputJsonObject,
    },
  });
  return toStoredAccount(row);
}

/** Replace an account's password hash. */
export async function updatePasswordHash(id: string, passwordHash: string): Promise<void> {
  await getPrismaClient().account.update({ where: { id }, data: { passwordHash } });
}

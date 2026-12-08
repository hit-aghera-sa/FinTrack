// src/db/account-store.ts
//
// SEEDED by the engine. The SHAPE is fixed and the BODY is yours (the data layer's lane).
//
// The engine-owned sign-in kernel (src/server/engine/auth.ts) keeps its accounts here: keep them in the app's own
// account table (with Prisma: a model with a unique email, a passwordHash string, the role or roles, a name, and
// whatever the brief adds; the sign-up form's other fields arrive in `profile`). Store exactly what you are handed:
// never hash, compare or check a password here, never issue a session or set a cookie (the kernel does), and never
// rename these exports or change their parameters. Emails arrive trimmed and lower case.
import { getPrismaClient } from './client.js';
/** Thrown until the store is built: the kernel answers 503 and names this file. */
export class AccountStoreNotBuilt extends Error {
    constructor() {
        super('The account store (src/db/account-store.ts) is not built yet: keep accounts in the app\'s account table.');
        this.name = 'AccountStoreNotBuilt';
    }
}
function toStoredAccount(row) {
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
export async function findAccountByEmail(email) {
    if (email === '')
        return null;
    const row = await getPrismaClient().account.findUnique({ where: { email } });
    return row === null ? null : toStoredAccount(row);
}
/** The account with this id, or null. */
export async function findAccountById(id) {
    if (id === '')
        return null;
    const row = await getPrismaClient().account.findUnique({ where: { id } });
    return row === null ? null : toStoredAccount(row);
}
/** Keep a new account and return it as stored. */
export async function createStoredAccount(input) {
    const row = await getPrismaClient().account.create({
        data: {
            email: input.email,
            passwordHash: input.passwordHash,
            roles: [...input.roles],
            name: input.name,
            profile: JSON.parse(JSON.stringify(input.profile ?? {})),
        },
    });
    return toStoredAccount(row);
}
/** Replace an account's password hash. */
export async function updatePasswordHash(id, passwordHash) {
    await getPrismaClient().account.update({ where: { id }, data: { passwordHash } });
}

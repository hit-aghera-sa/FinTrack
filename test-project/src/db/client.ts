// src/db/client.ts
//
// SEEDED by the engine. The SHAPE is fixed and the BODY is yours (the data layer's lane).
//
// src/server/index.ts is generated and FIXED: it calls connectDatabase() once before the server listens (a failure is
// logged and the server still starts) and disconnectDatabase() when it shuts down. Create the database client here
// (with Prisma: one PrismaClient, $connect() and $disconnect()), export it for the repositories, and keep this
// module free of side effects on import: never connect when it is imported. Never rename these two exports or
// change their signatures.

import { PrismaClient } from '@prisma/client';

let client: PrismaClient | null = null;

/** The one PrismaClient of the process, created on first use (never on import). It reads DATABASE_URL. */
export function getPrismaClient(): PrismaClient {
  if (client === null) {
    client = new PrismaClient();
  }
  return client;
}

/** Open the connection to the database. Throws when it cannot. */
export async function connectDatabase(): Promise<void> {
  await getPrismaClient().$connect();
}

/** Close the connection. Safe to call when nothing is connected. */
export async function disconnectDatabase(): Promise<void> {
  if (client === null) {
    return;
  }
  const current = client;
  client = null;
  await current.$disconnect();
}

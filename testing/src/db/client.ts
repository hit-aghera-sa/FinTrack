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

/** The one Prisma client of the app. Constructing it does not connect; the connection opens on connectDatabase(). */
export const prisma: PrismaClient = new PrismaClient();

/** Open the connection to the database. Throws when it cannot. */
export async function connectDatabase(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (typeof url !== 'string' || url.trim().length === 0) {
    throw new Error('DATABASE_URL is not set: the app cannot reach its PostgreSQL database.');
  }
  await prisma.$connect();
}

/** Close the connection. Safe to call when nothing is connected. */
export async function disconnectDatabase(): Promise<void> {
  await prisma.$disconnect();
}

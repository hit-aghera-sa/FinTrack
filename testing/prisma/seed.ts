// prisma/seed.ts
//
// Upserts the tasks the client approved on the My Tasks screen (mockup/approved-data.json), on fixed ids, so
// re-running the seed never duplicates them. Oldest first here; the screen shows them newest first.
// It never deletes anything.

import { PrismaClient } from '@prisma/client';

interface SeedTodo {
  id: string;
  title: string;
  done: boolean;
  createdAt: Date;
}

const SEED_TODOS: readonly SeedTodo[] = [
  {
    id: '5eed0000-0000-4000-8000-000000000001',
    title: 'Water the balcony plants',
    done: false,
    createdAt: new Date('2026-12-02T09:00:00.000Z'),
  },
  {
    id: '5eed0000-0000-4000-8000-000000000002',
    title: 'Renew car insurance',
    done: true,
    createdAt: new Date('2026-12-03T09:00:00.000Z'),
  },
  {
    id: '5eed0000-0000-4000-8000-000000000003',
    title: 'Buy groceries: milk, eggs, spinach',
    done: false,
    createdAt: new Date('2026-12-04T09:00:00.000Z'),
  },
  {
    id: '5eed0000-0000-4000-8000-000000000004',
    title: 'Pick up dry cleaning',
    done: true,
    createdAt: new Date('2026-12-05T09:00:00.000Z'),
  },
  {
    id: '5eed0000-0000-4000-8000-000000000005',
    title: 'Reply to Priya about the weekend trip',
    done: false,
    createdAt: new Date('2026-12-06T09:00:00.000Z'),
  },
  {
    id: '5eed0000-0000-4000-8000-000000000006',
    title: 'Book dentist appointment',
    done: false,
    createdAt: new Date('2026-12-07T09:00:00.000Z'),
  },
];

async function main(): Promise<void> {
  const prisma = new PrismaClient();
  try {
    for (const todo of SEED_TODOS) {
      await prisma.todo.upsert({
        where: { id: todo.id },
        update: { title: todo.title, done: todo.done, createdAt: todo.createdAt },
        create: { id: todo.id, title: todo.title, done: todo.done, createdAt: todo.createdAt },
      });
    }
    console.log(`Seeded ${SEED_TODOS.length} tasks.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});

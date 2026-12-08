// prisma/seed.ts
//
// Puts the client's approved "My Tasks" rows (mockup/approved-data.json, screen "/") into the database so QA opens
// the screen showing them: five tasks, three left to do. Create-if-missing by title: it never deletes or rewrites a
// task, and running it again changes nothing. The app has no accounts, so no account is touched.

import { PrismaClient } from '@prisma/client';

interface ApprovedTask {
  title: string;
  done: boolean;
  createdAt: Date;
}

const APPROVED_TASKS: readonly ApprovedTask[] = [
  {
    title: 'Book dentist appointment for next month',
    done: false,
    createdAt: new Date('2026-12-01T09:00:00.000Z'),
  },
  {
    title:
      'Pick up groceries: oats, spinach, lemons, olive oil and a loaf of sourdough from the bakery on Elm Street',
    done: true,
    createdAt: new Date('2026-12-02T09:00:00.000Z'),
  },
  {
    title: 'Reply to Priya about the weekend hike',
    done: false,
    createdAt: new Date('2026-12-03T09:00:00.000Z'),
  },
  {
    title: 'Renew library books',
    done: false,
    createdAt: new Date('2026-12-04T09:00:00.000Z'),
  },
  {
    title: 'Water the plants',
    done: true,
    createdAt: new Date('2026-12-05T09:00:00.000Z'),
  },
];

const prisma = new PrismaClient();

try {
  let created = 0;
  for (const task of APPROVED_TASKS) {
    const existing = await prisma.task.findFirst({ where: { title: task.title } });
    if (existing === null) {
      await prisma.task.create({
        data: { title: task.title, done: task.done, createdAt: task.createdAt },
      });
      created += 1;
    }
  }
  console.log(`Seeded ${created} approved task(s).`);
} finally {
  await prisma.$disconnect();
}

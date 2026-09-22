import dotenv from 'dotenv';
export default async function setup() {
  dotenv.config({ quiet: true });
  if (
    !process.env.TEST_DATABASE_URL ||
    !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')
  )
    throw new Error('Unsafe test database');
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  process.env.NODE_ENV = 'test';
  process.env.INITIAL_ADMIN_NAME = 'Test Patron';
  process.env.INITIAL_ADMIN_PASSWORD = 'Only-Test-Initial-Password!';
  const { Prisma } = await import('@prisma/client');
  const { db } = await import('../../server/src/database/client.js');
  const { seed } = await import('../../server/prisma/seed.js');
  const names = Prisma.dmmf.datamodel.models.map((m) => `"${m.dbName ?? m.name}"`).join(', ');
  await db.$executeRawUnsafe(`TRUNCATE TABLE ${names} RESTART IDENTITY CASCADE`);
  await seed();
  await db.$disconnect();
}

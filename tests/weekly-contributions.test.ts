import { beforeAll, afterAll, expect, it } from 'vitest';
import request from 'supertest';
import { Prisma } from '@prisma/client';
import { app } from '../server/src/app.js';
import { db } from '../server/src/database/client.js';
import { seed } from '../server/prisma/seed.js';
import { hashPassword } from '../server/src/auth/password.js';
import { isoWeek, weekStart, weekLabel } from '../shared/weeks.js';
const origin = 'http://localhost:5173';
const admin = request.agent(app);
const reader = request.agent(app);
let csrf = '',
  readerCsrf = '',
  actorId = '';
const members: string[] = [];
const post = (path: string, body: object) =>
  admin.post(`/api/${path}`).set('Origin', origin).set('X-CSRF-Token', csrf).send(body);
const patch = (path: string, body: object) =>
  admin.patch(`/api/${path}`).set('Origin', origin).set('X-CSRF-Token', csrf).send(body);
beforeAll(async () => {
  if (!new URL(process.env.DATABASE_URL!).pathname.endsWith('_test'))
    throw new Error('Unsafe database');
  await db.$executeRawUnsafe(
    `TRUNCATE TABLE ${Prisma.dmmf.datamodel.models.map((m) => `"${m.dbName ?? m.name}"`).join(', ')} RESTART IDENTITY CASCADE`,
  );
  await seed();
  const password = 'Weekly-Contributions-Test!';
  const passwordHash = await hashPassword(password);
  for (const [rank, agent] of [
    [9, admin],
    [4, reader],
  ] as const) {
    const user = await db.user.create({
      data: {
        icName: `Finance ${rank}`,
        normalizedName: `finance ${rank}`,
        rankId: rank,
        passwordHash,
        mustChangePassword: false,
      },
    });
    if (rank === 9) actorId = user.id;
    else
      await db.userPermission.create({
        data: { userId: user.id, permissionName: 'contributions.view' },
      });
    const login = await agent
      .post('/api/auth/login')
      .set('Origin', origin)
      .send({ icName: user.icName, password });
    expect(login.status).toBe(200);
    if (rank === 9) csrf = login.body.csrfToken;
    else readerCsrf = login.body.csrfToken;
  }
  for (const [name, status] of [
    ['Matjo Gova', 'AKTIV'],
    ['Second Member', 'AKTIV'],
    ['Absent Member', 'ABWESEND'],
    ['Inactive Member', 'INAKTIV'],
  ]) {
    const member = await db.member.create({ data: { name, rank: 4, status } });
    members.push(member.id);
  }
});
afterAll(() => db.$disconnect());

it('handles ISO week/year boundaries and date ranges', () => {
  expect(isoWeek(new Date('2027-01-01T00:00:00Z'))).toEqual({ year: 2026, week: 53 });
  expect(isoWeek(new Date('2024-12-30T00:00:00Z'))).toEqual({ year: 2025, week: 1 });
  expect(weekStart(2026, 39).toISOString()).toBe('2026-09-21T00:00:00.000Z');
  expect(weekLabel(2026, 39)).toBe('KW 39 · 21.09. – 27.09.2026');
});
it('uses the 50,000 default, includes only active members and prevents duplicate weeks', async () => {
  expect((await admin.get('/api/contributions/defaults')).body.weeklyAmount).toBe('50000');
  const results = await Promise.all([
    post('contributions/new-week', { week: 39, year: 2026 }),
    post('contributions/new-week', { week: 39, year: 2026 }),
  ]);
  expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  const rows = await db.weeklyContribution.findMany({ where: { week: 39, year: 2026 } });
  expect(rows).toHaveLength(2);
  expect(
    rows.every(
      (r) =>
        r.expected.toString() === '50000' && r.received.toString() === '0' && r.status === 'OFFEN',
    ),
  ).toBe(true);
  expect(rows.map((r) => r.memberId).sort()).toEqual(members.slice(0, 2).sort());
  expect(
    (await post('contributions', { week: 39, year: 2026, memberId: members[0], expected: 30000 }))
      .status,
  ).toBe(409);
  expect((await post('contributions/new-week', { week: 53, year: 2025 })).status).toBe(400);
});
it('books partial and complete payments with note, author, timestamps and audit atomically', async () => {
  const row = await db.weeklyContribution.findFirstOrThrow({
    where: { memberId: members[0], week: 39 },
  });
  const partial = await post(`contributions/${row.id}/payment`, {
    amount: 12500,
    note: 'Erste Rate',
  });
  expect(partial.status, JSON.stringify(partial.body)).toBe(200);
  expect(partial.body).toMatchObject({
    received: '12500',
    status: 'TEILWEISE',
    processedBy: 'Finance 9',
  });
  expect(partial.body.receivedAt).toBeTruthy();
  const payment = await db.contributionPayment.findFirstOrThrow({
    where: { contributionId: row.id },
  });
  expect(payment).toMatchObject({ recordedBy: actorId, note: 'Erste Rate' });
  expect(payment.amount.toString()).toBe('12500');
  expect(
    await db.auditLog.count({ where: { entityId: row.id, action: 'CONTRIBUTION_PAYMENT' } }),
  ).toBe(1);
  const list = await admin.get('/api/contributions?week=39&year=2026&q=Matjo&status=TEILWEISE');
  expect(list.body.items).toHaveLength(1);
  expect(list.body.items[0].outstanding).toBe('37500');
  expect(list.body.summary).toMatchObject({
    expected: '100000',
    received: '12500',
    outstanding: '87500',
    fulfilled: 12.5,
    weekTotal: 2,
  });
  expect((await post(`contributions/${row.id}/payment`, { amount: 37500.01 })).status).toBe(400);
  expect((await post(`contributions/${row.id}/payment`, { amount: -1 })).status).toBe(400);
  expect((await post(`contributions/${row.id}/payment`, { amount: 0.001 })).status).toBe(400);
  const complete = await Promise.all([
    post(`contributions/${row.id}/payment`, { complete: true }),
    post(`contributions/${row.id}/payment`, { complete: true }),
  ]);
  expect(complete.map((r) => r.status)).toEqual([200, 200]);
  expect(complete[0].body).toMatchObject({ received: '50000', status: 'ERHALTEN' });
  expect(complete[0].body.completedAt).toBeTruthy();
  expect(await db.contributionPayment.count({ where: { contributionId: row.id } })).toBe(2);
  expect(
    (
      await db.contributionPayment.aggregate({
        where: { contributionId: row.id },
        _sum: { amount: true },
      })
    )._sum.amount?.toString(),
  ).toBe('50000');
});
it('serializes concurrent partial payments without lost updates or overpayment', async () => {
  const row = await db.weeklyContribution.findFirstOrThrow({
    where: { memberId: members[1], week: 39 },
  });
  const results = await Promise.all([
    post(`contributions/${row.id}/payment`, { amount: 30000 }),
    post(`contributions/${row.id}/payment`, { amount: 30000 }),
  ]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
  expect(
    (await db.weeklyContribution.findUniqueOrThrow({ where: { id: row.id } })).received.toString(),
  ).toBe('30000');
  expect((await patch(`contributions/${row.id}`, { expected: 29000 })).status).toBe(400);
  expect((await patch(`contributions/${row.id}`, { status: 'BEFREIT' })).status).toBe(200);
  expect((await post(`contributions/${row.id}/payment`, { complete: true })).status).toBe(400);
  const list = await admin.get('/api/contributions?week=39&year=2026&status=BEFREIT');
  expect(list.body.items[0].outstanding).toBe('0');
  expect(list.body.summary).toMatchObject({
    expected: '80000',
    received: '80000',
    outstanding: '0',
    fulfilled: 100,
  });
});
it('changes the default for new weeks/entries only and allows individual amounts', async () => {
  expect((await patch('contributions/defaults', { weeklyAmount: 60000 })).status).toBe(200);
  expect((await post('contributions/new-week', { week: 40, year: 2026 })).status).toBe(201);
  expect(
    (await db.weeklyContribution.findFirstOrThrow({ where: { week: 39 } })).expected.toString(),
  ).toBe('50000');
  expect(
    (await db.weeklyContribution.findFirstOrThrow({ where: { week: 40 } })).expected.toString(),
  ).toBe('60000');
  const special = await post('contributions', {
    week: 40,
    year: 2026,
    memberId: members[2],
    expected: 7500,
    notes: 'Nachtrag',
  });
  expect(special.status).toBe(201);
  expect(special.body).toMatchObject({ expected: '7500', status: 'OFFEN', notes: 'Nachtrag' });
  expect(
    (await post('contributions', { week: 40, year: 2026, memberId: members[3] })).body.expected,
  ).toBe('60000');
  expect(await db.auditLog.count({ where: { action: 'CONTRIBUTION_DEFAULT_UPDATE' } })).toBe(1);
});
it('enforces view/manage on every contribution API, including defaults and payment shortcuts', async () => {
  expect((await reader.get('/api/contributions?week=39&year=2026')).status).toBe(200);
  const row = await db.weeklyContribution.findFirstOrThrow({ where: { week: 40 } });
  for (const [path, body] of [
    ['contributions/new-week', { week: 41, year: 2026 }],
    ['contributions', { week: 41, year: 2026, memberId: members[0] }],
    [`contributions/${row.id}/payment`, { amount: 5 }],
    [`contributions/${row.id}/receive`, {}],
  ] as const)
    expect(
      (
        await reader
          .post(`/api/${path}`)
          .set('Origin', origin)
          .set('X-CSRF-Token', readerCsrf)
          .send(body)
      ).status,
    ).toBe(403);
  expect(
    (
      await reader
        .patch('/api/contributions/defaults')
        .set('Origin', origin)
        .set('X-CSRF-Token', readerCsrf)
        .send({ weeklyAmount: 1 })
    ).status,
  ).toBe(403);
  expect(
    (
      await reader
        .patch(`/api/contributions/${row.id}`)
        .set('Origin', origin)
        .set('X-CSRF-Token', readerCsrf)
        .send({ received: 1 })
    ).status,
  ).toBe(403);
  expect((await request(app).get('/api/contributions/defaults')).status).toBe(401);
  expect(
    (
      await admin
        .post(`/api/contributions/${row.id}/payment`)
        .set('Origin', origin)
        .send({ amount: 5 })
    ).status,
  ).toBe(403);
});

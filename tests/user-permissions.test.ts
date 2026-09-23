import { afterAll, beforeAll, expect, it } from 'vitest';
import request from 'supertest';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { app } from '../server/src/app.js';
import { db } from '../server/src/database/client.js';
import { seed } from '../server/prisma/seed.js';
import { hashPassword } from '../server/src/auth/password.js';

const origin = 'http://localhost:5173';
const password = 'Individual-Permissions-Test!';
const people: Record<
  number,
  { id: string; memberId: string; agent: ReturnType<typeof request.agent>; csrf: string }
> = {};
async function login(rank: number) {
  const result = await people[rank].agent
    .post('/api/auth/login')
    .set('Origin', origin)
    .send({ icName: `Individual ${rank}`, password });
  expect(result.status).toBe(200);
  people[rank].csrf = result.body.csrfToken;
}
const patch = (rank: number, path: string, data: object) =>
  people[rank].agent
    .patch(`/api/${path}`)
    .set('Origin', origin)
    .set('X-CSRF-Token', people[rank].csrf)
    .send(data);
const permissions = (target: number, values: string[], actor = 12) =>
  patch(actor, `users/${people[target].id}/permissions`, { permissions: values });
beforeAll(async () => {
  if (!new URL(process.env.DATABASE_URL!).pathname.endsWith('_test'))
    throw new Error('Unsafe database');
  await db.$executeRawUnsafe(
    `TRUNCATE TABLE ${Prisma.dmmf.datamodel.models.map((m) => `"${m.dbName ?? m.name}"`).join(', ')} RESTART IDENTITY CASCADE`,
  );
  await seed();
  const passwordHash = await hashPassword(password);
  for (const rank of [4, 8, 10, 12]) {
    const user = await db.user.create({
      data: {
        icName: `Individual ${rank}`,
        normalizedName: `individual ${rank}`,
        rankId: rank,
        passwordHash,
        mustChangePassword: false,
      },
    });
    const member = await db.member.create({ data: { name: user.icName, rank, userId: user.id } });
    people[rank] = { id: user.id, memberId: member.id, agent: request.agent(app), csrf: '' };
    await login(rank);
  }
});
afterAll(() => db.$disconnect());
it('loads existing member data and rejects absent or invalid members normally', async () => {
  expect((await people[12].agent.get(`/api/members/${people[4].memberId}`)).body).toMatchObject({
    name: 'Individual 4',
    rank: 4,
    userId: people[4].id,
  });
  expect((await people[12].agent.get(`/api/members/${randomUUID()}`)).status).toBe(404);
  expect((await people[12].agent.get('/api/members/invalid')).status).toBe(400);
  expect((await people[4].agent.get(`/api/members/${people[4].memberId}`)).status).toBe(403);
});
it('requires accounts.manage, authentication and CSRF for permission administration', async () => {
  const path = `/api/users/${people[4].id}/permissions`;
  expect((await request(app).get(path)).status).toBe(401);
  for (const rank of [4, 8]) {
    expect((await people[rank].agent.get(path)).status).toBe(403);
    expect((await permissions(4, ['routes.view'], rank)).status).toBe(403);
  }
  expect((await people[10].agent.get(path)).status).toBe(200);
  expect(
    (await people[12].agent.patch(path).set('Origin', origin).send({ permissions: [] })).status,
  ).toBe(403);
  expect((await permissions(4, ['invented.permission'])).status).toBe(400);
  expect(
    (await patch(12, `users/${people[4].id}/permissions`, { permissions: [], rank: 12 })).status,
  ).toBe(400);
});
it('adds effective operational and leadership rights while retaining rank and logs before/after', async () => {
  const result = await permissions(4, ['routes.manage', 'factions.view', 'memberInfo.manage']);
  expect(result.status, JSON.stringify(result.body)).toBe(200);
  expect(result.body.rank).toBe(4);
  expect(result.body.rankPermissions).toEqual(['memberInfo.view']);
  expect(result.body.additionalPermissions).toEqual(
    expect.arrayContaining(['routes.view', 'routes.manage', 'factions.view', 'memberInfo.manage']),
  );
  expect((await people[4].agent.get('/api/routes')).status).toBe(401);
  await login(4);
  for (const path of ['routes', 'factions'])
    expect((await people[4].agent.get(`/api/${path}`)).status).toBe(200);
  const post = await people[4].agent
    .post('/api/routes')
    .set('Origin', origin)
    .set('X-CSRF-Token', people[4].csrf)
    .send({ name: 'Delegated route' });
  expect(post.status).toBe(201);
  expect((await people[4].agent.get('/api/auth/me')).body.user.permissions).toContain(
    'memberInfo.manage',
  );
  expect((await people[4].agent.get('/api/users')).status).toBe(403);
  const event = await db.auditLog.findFirstOrThrow({
    where: { entityId: people[4].id, action: 'PERMISSIONS_CHANGE' },
  });
  expect(event.beforeData).toEqual({ permissions: [] });
  expect(event.afterData).toEqual({ permissions: result.body.additionalPermissions });
  expect((await db.member.findUniqueOrThrow({ where: { id: people[4].memberId } })).rank).toBe(4);
});
it('removes only individual rights and preserves all rank rights', async () => {
  expect((await permissions(4, [])).status).toBe(200);
  await login(4);
  expect((await people[4].agent.get('/api/routes')).status).toBe(403);
  expect((await people[4].agent.get('/api/auth/me')).body.user.permissions).toEqual([
    'memberInfo.view',
  ]);
  expect((await permissions(8, ['factions.view'])).status).toBe(200);
  expect((await permissions(8, [])).status).toBe(200);
  await login(8);
  expect((await people[8].agent.get('/api/routes')).status).toBe(200);
  expect((await people[8].agent.get('/api/factions')).status).toBe(403);
});
it('does not erase newly assigned non-operational rights in the existing account editor', async () => {
  await permissions(4, ['factions.view', 'audit.view']);
  expect(
    (await patch(12, `users/${people[4].id}`, { note: 'Updated', permissions: ['routes.manage'] }))
      .status,
  ).toBe(200);
  const state = await people[12].agent.get(`/api/users/${people[4].id}/permissions`);
  expect(state.body.additionalPermissions).toEqual(
    expect.arrayContaining(['factions.view', 'audit.view', 'routes.manage', 'routes.view']),
  );
});
it('prevents self escalation through both new and existing endpoints and limits delegation', async () => {
  await permissions(4, ['accounts.manage']);
  await login(4);
  expect((await permissions(4, ['routes.manage'], 4)).status).toBe(403);
  expect((await patch(4, `users/${people[4].id}`, { permissions: ['routes.manage'] })).status).toBe(
    403,
  );
  expect((await patch(4, `users/${people[4].id}`, { rank: 12 })).status).toBe(403);
  expect((await permissions(8, ['audit.view'], 4)).status).toBe(403);
  expect((await db.user.findUniqueOrThrow({ where: { id: people[4].id } })).rankId).toBe(4);
  expect((await permissions(12, [], 12)).status).toBe(403);
});
it('reports missing accounts and rejects deactivated administrators', async () => {
  expect((await people[12].agent.get(`/api/users/${randomUUID()}/permissions`)).status).toBe(404);
  await db.user.update({ where: { id: people[10].id }, data: { status: 'INAKTIV' } });
  expect((await permissions(4, [], 10)).status).toBe(401);
});

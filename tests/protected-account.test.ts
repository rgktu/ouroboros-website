import { afterAll, beforeAll, expect, it } from 'vitest';
import request from 'supertest';
import { Prisma } from '@prisma/client';
import { app } from '../server/src/app.js';
import { db } from '../server/src/database/client.js';
import { seed } from '../server/prisma/seed.js';
import { hashPassword, verifyPassword } from '../server/src/auth/password.js';
import { permissionNames } from '../shared/permissions.js';

const origin = 'http://localhost:5173';
const password = 'Protected-Account-Test!';
const owner = request.agent(app);
const leaders = new Map<number, { agent: ReturnType<typeof request.agent>; csrf: string }>();
let ownerId: string;
let ownerCsrf: string;

beforeAll(async () => {
  if (!new URL(process.env.DATABASE_URL!).pathname.endsWith('_test'))
    throw new Error('Unsafe database');
  await db.$executeRawUnsafe(
    `TRUNCATE TABLE ${Prisma.dmmf.datamodel.models.map((m) => `"${m.dbName ?? m.name}"`).join(', ')} RESTART IDENTITY CASCADE`,
  );
  process.env.INITIAL_ADMIN_NAME = 'Jordann Blackwood';
  process.env.INITIAL_ADMIN_PASSWORD = password;
  await seed();
  const user = await db.user.findUniqueOrThrow({ where: { normalizedName: 'jordann blackwood' } });
  expect(user.isProtected).toBe(true);
  ownerId = user.id;
  await db.user.update({ where: { id: ownerId }, data: { mustChangePassword: false } });
  const login = await owner.post('/api/auth/login').set('Origin', origin)
    .send({ icName: user.icName, password });
  expect(login.status).toBe(200);
  ownerCsrf = login.body.csrfToken;
  const passwordHash = await hashPassword(password);
  for (const rank of [10, 11, 12]) {
    const icName = `Other Admin ${rank}`;
    await db.user.create({ data: {
      icName, normalizedName: icName.toLowerCase(), rankId: rank,
      passwordHash, mustChangePassword: false,
    } });
    const agent = request.agent(app);
    const response = await agent.post('/api/auth/login').set('Origin', origin).send({ icName, password });
    expect(response.status).toBe(200);
    leaders.set(rank, { agent, csrf: response.body.csrfToken });
  }
});
afterAll(() => db.$disconnect());

it.each([10, 11, 12])('blocks every account administration path for rank %i without side effects', async (rank) => {
  const { agent, csrf } = leaders.get(rank)!;
  const before = await db.user.findUniqueOrThrow({ where: { id: ownerId } });
  const sessions = await db.session.findMany({ where: { userId: ownerId } });
  const auditCount = await db.auditLog.count({ where: { entityId: ownerId } });
  for (const body of [{ icName: 'Renamed Owner' }, { rank: 1 }, { note: 'Changed' }, { permissions: [] }]) {
    const response = await agent.patch(`/api/users/${ownerId}`).set('Origin', origin)
      .set('X-CSRF-Token', csrf).send(body);
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('PROTECTED_ACCOUNT');
  }
  const permissions = await agent.patch(`/api/users/${ownerId}/permissions`).set('Origin', origin)
    .set('X-CSRF-Token', csrf).send({ permissions: [], deniedPermissions: ['accounts.manage', 'users.view'] });
  expect(permissions.status).toBe(403);
  expect(permissions.body.error.code).toBe('PROTECTED_ACCOUNT');
  for (const action of ['disable', 'enable', 'reset-password', 'revoke-sessions']) {
    const response = await agent.post(`/api/users/${ownerId}/${action}`).set('Origin', origin)
      .set('X-CSRF-Token', csrf);
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('PROTECTED_ACCOUNT');
  }
  expect(await db.user.findUniqueOrThrow({ where: { id: ownerId } })).toEqual(before);
  expect(await db.session.findMany({ where: { userId: ownerId } })).toEqual(sessions);
  expect(await db.userPermission.count({ where: { userId: ownerId } })).toBe(0);
  expect(await db.auditLog.count({ where: { entityId: ownerId } })).toBe(auditCount);
  const profile = await owner.get('/api/auth/me');
  expect(profile.status).toBe(200);
  expect(profile.body.user.permissions).toEqual(expect.arrayContaining(permissionNames));
});

it('exposes protection for account and member permission screens and rejects flag changes', async () => {
  const { agent, csrf } = leaders.get(12)!;
  expect((await agent.get(`/api/users/${ownerId}`)).body.isProtected).toBe(true);
  expect((await agent.get(`/api/users/${ownerId}/permissions`)).body.isProtected).toBe(true);
  const response = await agent.patch(`/api/users/${ownerId}`).set('Origin', origin)
    .set('X-CSRF-Token', csrf).send({ isProtected: false });
  expect(response.status).toBe(400);
  const create = await agent.post('/api/users').set('Origin', origin)
    .set('X-CSRF-Token', csrf).send({ icName: 'Fake Owner', rank: 12, isProtected: true });
  expect(create.status).toBe(400);
});

it('allows the protected administrator to manage ordinary accounts', async () => {
  const create = await owner.post('/api/users').set('Origin', origin)
    .set('X-CSRF-Token', ownerCsrf).send({ icName: 'Ordinary Account', rank: 1 });
  expect(create.status).toBe(201);
  expect(create.body.user.isProtected).toBe(false);
  const id = create.body.user.id;
  const update = await owner.patch(`/api/users/${id}`).set('Origin', origin)
    .set('X-CSRF-Token', ownerCsrf).send({ rank: 4 });
  expect(update.status).toBe(200);
  const disable = await owner.post(`/api/users/${id}/disable`).set('Origin', origin)
    .set('X-CSRF-Token', ownerCsrf);
  expect(disable.status).toBe(200);
  expect(disable.body.user.status).toBe('INAKTIV');
});

it('prevents self-disable but retains personal password changes and logout', async () => {
  const disable = await owner.post(`/api/users/${ownerId}/disable`).set('Origin', origin)
    .set('X-CSRF-Token', ownerCsrf);
  expect(disable.status).toBe(403);
  const newPassword = 'Changed-Protected-Account-Test!';
  const change = await owner.post('/api/auth/change-password').set('Origin', origin)
    .set('X-CSRF-Token', ownerCsrf).send({ currentPassword: password, newPassword });
  expect(change.status).toBe(200);
  const user = await db.user.findUniqueOrThrow({ where: { id: ownerId } });
  expect(await verifyPassword(user.passwordHash, newPassword)).toBe(true);
  expect(user.isProtected).toBe(true);
  expect((await owner.get('/api/auth/me')).status).toBe(200);
  const logout = await owner.post('/api/auth/logout').set('Origin', origin)
    .set('X-CSRF-Token', change.body.csrfToken);
  expect(logout.status).toBe(200);
  expect((await owner.get('/api/auth/me')).status).toBe(401);
});

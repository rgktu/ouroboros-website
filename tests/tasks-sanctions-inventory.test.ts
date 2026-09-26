import { afterAll, beforeAll, expect, it } from 'vitest';
import request from 'supertest';
import { Prisma } from '@prisma/client';
import { app } from '../server/src/app.js';
import { db } from '../server/src/database/client.js';
import { seed } from '../server/prisma/seed.js';
import { hashPassword } from '../server/src/auth/password.js';

const origin = 'http://localhost:5173';
const password = 'Tasks-Inventory-Test!';
const actors: Record<
  number,
  { id: string; memberId: string; agent: ReturnType<typeof request.agent>; csrf: string }
> = {};
const send = (rank: number, method: 'post' | 'patch', path: string, data: object) =>
  actors[rank].agent[method](`/api/${path}`)
    .set('Origin', origin)
    .set('X-CSRF-Token', actors[rank].csrf)
    .send(data);
async function login(rank: number) {
  const response = await actors[rank].agent
    .post('/api/auth/login')
    .set('Origin', origin)
    .send({ icName: `Feature ${rank}`, password });
  expect(response.status).toBe(200);
  actors[rank].csrf = response.body.csrfToken;
}
beforeAll(async () => {
  if (!new URL(process.env.DATABASE_URL!).pathname.endsWith('_test'))
    throw new Error('Unsafe database');
  await db.$executeRawUnsafe(
    `TRUNCATE TABLE ${Prisma.dmmf.datamodel.models.map((m) => `"${m.dbName ?? m.name}"`).join(', ')} RESTART IDENTITY CASCADE`,
  );
  await seed();
  const passwordHash = await hashPassword(password);
  for (const rank of [1, 4, 5, 8, 9, 10, 12]) {
    const user = await db.user.create({
      data: {
        icName: `Feature ${rank}`,
        normalizedName: `feature ${rank}`,
        rankId: rank,
        passwordHash,
        mustChangePassword: false,
      },
    });
    const member = await db.member.create({ data: { name: user.icName, rank, userId: user.id } });
    actors[rank] = { id: user.id, memberId: member.id, agent: request.agent(app), csrf: '' };
    await login(rank);
  }
});
afterAll(() => db.$disconnect());

for (const [resource, rank] of [
  ['warden-tasks', 8],
  ['money-tasks', 9],
] as const) {
  it(`${resource}: edits due dates, completes and reopens with audit and server authorization`, async () => {
    const created = await send(rank, 'post', resource, {
      name: 'Fällige Aufgabe',
      description: 'Beschreibung',
      notes: 'Notiz',
      dueAt: '2026-09-28',
      priority: 'HOCH',
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const path = `${resource}/${created.body.id}`;
    const edited = await send(rank, 'patch', path, { dueAt: '2026-10-02', description: 'Neu' });
    expect(edited.status).toBe(200);
    expect(edited.body.dueAt).toMatch(/^2026-10-02/);
    expect((await send(1, 'patch', path, { status: 'ERLEDIGT' })).status).toBe(403);
    expect((await send(rank, 'patch', path, { dueAt: '2026-02-31' })).status).toBe(400);
    const completed = await send(rank, 'patch', path, { status: 'ERLEDIGT' });
    expect(completed.status).toBe(200);
    expect(completed.body.status).toBe('ERLEDIGT');
    expect(Date.parse(completed.body.completedAt)).toBeGreaterThanOrEqual(
      Date.parse(created.body.createdAt),
    );
    expect(Date.parse(completed.body.updatedAt)).toBeGreaterThan(
      Date.parse(created.body.updatedAt),
    );
    expect((await send(rank, 'patch', path, { status: 'ERLEDIGT' })).body.completedAt).toBe(
      completed.body.completedAt,
    );
    const reopened = await send(rank, 'patch', path, { status: 'OFFEN', dueAt: null });
    expect(reopened.body.completedAt).toBeNull();
    expect(reopened.body.dueAt).toBeNull();
    expect(
      await db.auditLog.count({ where: { entityId: created.body.id } }),
    ).toBeGreaterThanOrEqual(4);
  });
}

it('personal sanctions and count are bound to the session member, never supplied IDs', async () => {
  const own = await send(9, 'post', 'sanctions', {
    memberId: actors[1].memberId,
    name: 'Persönliche Maßnahme',
    reason: 'Testgrund',
    amount: 500,
    dueAt: '2026-10-01',
    notes: 'Eigene Notiz',
  });
  expect(own.status, JSON.stringify(own.body)).toBe(201);
  const other = await send(9, 'post', 'sanctions', {
    memberId: actors[4].memberId,
    name: 'Fremde Sanktion',
    amount: 200,
  });
  expect(other.status).toBe(201);
  const path = '/api/member-info/my-sanctions';
  const list = await actors[1].agent.get(path);
  expect(list.body.items.map((i: { id: string }) => i.id)).toEqual([own.body.id]);
  expect(list.body.items[0]).toMatchObject({
    reason: 'Testgrund',
    notes: 'Eigene Notiz',
    name: own.body.name,
  });
  expect((await actors[1].agent.get(`${path}/count`)).body.count).toBe(1);
  expect((await actors[1].agent.get(`${path}/${own.body.id}`)).status).toBe(200);
  expect((await actors[1].agent.get(`${path}/${other.body.id}`)).status).toBe(404);
  expect((await actors[1].agent.get(`${path}?memberId=${actors[4].memberId}`)).status).toBe(400);
  expect((await actors[1].agent.get('/api/sanctions')).status).toBe(403);
  expect(
    (await send(1, 'patch', `member-info/my-sanctions/${own.body.id}`, { status: 'ERLEDIGT' }))
      .status,
  ).toBe(404);
  expect((await send(9, 'post', `sanctions/${own.body.id}/payment`, { amount: 500 })).status).toBe(
    200,
  );
  expect((await actors[1].agent.get(`${path}/count`)).body.count).toBe(0);
  expect((await actors[4].agent.get(`${path}/count`)).body.count).toBe(1);
  await db.member.update({ where: { id: actors[1].memberId }, data: { userId: null } });
  expect((await actors[1].agent.get(path)).body.items).toEqual([]);
  expect((await actors[1].agent.get(`${path}/${own.body.id}`)).status).toBe(404);
  await db.member.update({ where: { id: actors[1].memberId }, data: { userId: actors[1].id } });
});

let itemId = '';
it('persists own duty status and location; rejects changing another member', async () => {
  const path = 'member-info/online';
  expect((await send(1, 'patch', path, { isOnline: true, onlineLocation: 'HQ' })).status).toBe(200);
  const first = (await actors[4].agent.get(`/api/${path}`)).body.items.find((item: { id: string }) => item.id === actors[1].memberId);
  expect(first).toMatchObject({ isOnline: true, onlineLocation: 'HQ', self: false });
  expect(first.onlineSince).toBeTruthy();
  expect((await send(4, 'patch', path, { isOnline: false, memberId: actors[1].memberId })).status).toBe(400);
  expect((await send(1, 'patch', path, { isOnline: true, onlineLocation: 'Route' })).status).toBe(200);
  const saved = await db.member.findUniqueOrThrow({ where: { id: actors[1].memberId } });
  expect(saved.onlineSince!.toISOString()).toBe(first.onlineSince);
  expect(saved.onlineLocation).toBe('Route');
  expect((await send(1, 'patch', path, { isOnline: false })).status).toBe(200);
  expect(await db.member.findUniqueOrThrow({ where: { id: actors[1].memberId } })).toMatchObject({ isOnline: false, onlineLocation: null, onlineSince: null });
  expect((await request(app).get(`/api/${path}`)).status).toBe(401);
});
it('inventory uses individual low-rank view/manage permissions and denies unauthorized requests', async () => {
  expect((await request(app).get('/api/inventory')).status).toBe(401);
  expect((await actors[1].agent.get('/api/inventory')).status).toBe(403);
  for (const [rank, permission] of [
    [4, 'inventory.view'],
    [5, 'inventory.manage'],
  ] as const) {
    expect(
      (
        await send(12, 'patch', `users/${actors[rank].id}/permissions`, {
          permissions: [permission],
        })
      ).status,
    ).toBe(200);
    await login(rank);
    expect((await actors[rank].agent.get('/api/inventory')).status).toBe(200);
  }
  expect((await send(4, 'post', 'inventory', { name: 'Verboten', quantity: 1 })).status).toBe(403);
  const created = await send(5, 'post', 'inventory', {
    name: 'Werkzeug',
    category: 'Ausrüstung',
    quantity: 20,
    minimumStock: 10,
    notes: 'Anfang',
  });
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  expect(created.body).toMatchObject({
    status: 'AUSREICHEND',
    createdBy: actors[5].id,
    unit: 'Stück',
  });
  itemId = created.body.id;
  for (const rank of [1, 4]) {
    expect((await send(rank, 'patch', `inventory/${itemId}`, { minimumStock: 0 })).status).toBe(
      403,
    );
    expect(
      (await send(rank, 'post', `inventory/${itemId}/movements`, { direction: 'in', amount: 1 }))
        .status,
    ).toBe(403);
  }
  expect(
    (
      await send(5, 'post', 'inventory', {
        name: 'Fälschung',
        quantity: 1,
        createdBy: actors[12].id,
      })
    ).status,
  ).toBe(400);
  expect((await send(5, 'patch', `inventory/${itemId}`, { quantity: 100 })).status).toBe(400);
});

it('inventory movements and history are atomic; invalid/negative stock never changes the ledger', async () => {
  const path = `inventory/${itemId}`;
  expect(
    (await send(5, 'post', `${path}/movements`, { direction: 'in', amount: 5, note: 'Lieferung' }))
      .body.quantity,
  ).toBe('25');
  expect(
    (await send(5, 'post', `${path}/movements`, { direction: 'out', amount: 17, note: 'Ausgabe' }))
      .body,
  ).toMatchObject({ quantity: '8', status: 'NIEDRIG' });
  const history = await actors[4].agent.get(`/api/${path}/movements`);
  expect(history.body.total).toBe(3);
  expect(history.body.items[0]).toMatchObject({
    before: '25',
    change: '-17',
    after: '8',
    userId: actors[5].id,
    note: 'Ausgabe',
  });
  const rejected = await send(5, 'post', `${path}/movements`, { direction: 'out', amount: 10 });
  expect(rejected.status).toBe(400);
  expect(JSON.stringify(rejected.body)).toContain('Nicht genügend Bestand');
  expect((await actors[4].agent.get(`/api/${path}`)).body.quantity).toBe('8');
  expect(await db.inventoryMovement.count({ where: { itemId } })).toBe(3);
  expect((await send(5, 'patch', path, { minimumStock: -1 })).status).toBe(400);
  expect((await send(5, 'post', `${path}/movements`, { direction: 'out', amount: 0 })).status).toBe(
    400,
  );
  expect((await send(5, 'patch', path, { minimumStock: 5 })).body.status).toBe('AUSREICHEND');
  expect(
    (await send(5, 'post', `${path}/movements`, { direction: 'out', amount: 8 })).body.status,
  ).toBe('LEER');
  expect(
    await db.auditLog.count({ where: { entityId: itemId, action: 'INVENTORY_MOVEMENT' } }),
  ).toBe(3);
});

it('concurrent withdrawals cannot overspend and summary/search/filter reflect actual categories', async () => {
  const created = await send(5, 'post', 'inventory', {
    name: 'Verbandskasten',
    category: 'Medizin',
    quantity: 5,
    minimumStock: 2,
  });
  expect(created.status).toBe(201);
  const responses = await Promise.all(
    [1, 2].map(() =>
      send(5, 'post', `inventory/${created.body.id}/movements`, { direction: 'out', amount: 4 }),
    ),
  );
  expect(responses.map((r) => r.status).sort()).toEqual([201, 400]);
  expect((await actors[4].agent.get(`/api/inventory/${created.body.id}`)).body).toMatchObject({
    quantity: '1',
    status: 'NIEDRIG',
  });
  expect(await db.inventoryMovement.count({ where: { itemId: created.body.id } })).toBe(2);
  await send(5, 'post', 'inventory', {
    name: 'Schrauben',
    category: 'Ausrüstung',
    quantity: 20,
    minimumStock: 1,
  });
  expect((await actors[4].agent.get('/api/inventory')).body.summary).toEqual({
    articles: 3,
    categories: 2,
    low: 2,
  });
  expect(
    (await actors[4].agent.get('/api/inventory?status=empty')).body.items.map(
      (i: { id: string }) => i.id,
    ),
  ).toEqual([itemId]);
  expect((await actors[4].agent.get('/api/inventory?status=low')).body.total).toBe(2);
  expect((await actors[4].agent.get('/api/inventory?category=Medizin&q=VERBAND')).body.total).toBe(
    1,
  );
  expect((await actors[4].agent.get('/api/inventory?q=keinTreffer')).body.total).toBe(0);
  expect((await actors[1].agent.get(`/api/inventory/${itemId}/movements`)).status).toBe(403);
  expect(
    (
      await send(12, 'patch', `users/${actors[5].id}/permissions`, {
        permissions: ['inventory.manage'],
        deniedPermissions: ['inventory.view'],
      })
    ).status,
  ).toBe(200);
  await login(5);
  expect((await actors[5].agent.get('/api/inventory')).status).toBe(403);
  expect(
    (await send(5, 'post', `inventory/${itemId}/movements`, { direction: 'in', amount: 1 })).status,
  ).toBe(403);
});

for (const [channel, recipient] of [
  ['general', 1],
  ['management', 8],
  ['leadership', 10],
] as const) {
  it(`${channel}: persistent unread excludes own posts and survives logout/login`, async () => {
    const sent = await send(12, 'post', `chats/${channel}/messages`, {
      content: 'Neue Gruppennachricht',
    });
    expect(sent.status, JSON.stringify(sent.body)).toBe(201);
    const unread = async (rank: number) =>
      (await actors[rank].agent.get('/api/chats/inbox')).body.items.find(
        (i: { key: string }) => i.key.toLowerCase() === channel,
      )?.unread;
    expect(await unread(recipient)).toBe(1);
    expect(await unread(12)).toBe(0);
    expect(
      (await send(recipient, 'post', `chats/${channel}/read`, { messageId: sent.body.id })).status,
    ).toBe(200);
    expect(await unread(recipient)).toBe(0);
    expect((await send(recipient, 'post', 'auth/logout', {})).status).toBe(200);
    await login(recipient);
    expect(await unread(recipient)).toBe(0);
    await send(12, 'post', `chats/${channel}/messages`, { content: 'Nach dem Lesen' });
    expect(await unread(recipient)).toBe(1);
    if (channel !== 'general')
      expect((await actors[1].agent.get(`/api/chats/${channel}/messages`)).status).toBe(403);
  });
}

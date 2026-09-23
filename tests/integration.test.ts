import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { Prisma } from '@prisma/client';
import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { app } from '../server/src/app.js';
import { db } from '../server/src/database/client.js';
import { seed } from '../server/prisma/seed.js';
import { ranks } from '../shared/permissions.js';
import { resources } from '../shared/resources.js';
import { verifyPassword } from '../server/src/auth/password.js';

const origin = 'http://localhost:5173';
const password = 'Personal-Test-Password-2026!';
type Agent = ReturnType<typeof request.agent>;
const admin = request.agent(app);
let csrf = '';
const ids: Record<string, string> = {};
const actors: { agent: Agent; csrf: string; id: string; initialPassword: string; name: string }[] =
  [];
const create = (path: string, body: object) =>
  admin.post(`/api/${path}`).set('Origin', origin).set('X-CSRF-Token', csrf).send(body);
const update = (path: string, body: object) =>
  admin.patch(`/api/${path}`).set('Origin', origin).set('X-CSRF-Token', csrf).send(body);
beforeAll(async () => {
  if (!new URL(process.env.DATABASE_URL!).pathname.endsWith('_test'))
    throw new Error('Refusing to reset a non-test database');
  const tables = Prisma.dmmf.datamodel.models.map((m) => `"${m.dbName ?? m.name}"`).join(', ');
  await db.$executeRawUnsafe(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE`);
  await seed();
});
afterAll(async () => {
  await db.$disconnect();
});

describe('Bootstrap and secure authentication against PostgreSQL', () => {
  it('seeds all ranks, exact faction leadership, no fake productive records, and is repeatable', async () => {
    await Promise.all([seed(), seed()]);
    expect(await db.rank.count()).toBe(12);
    expect(await db.faction.count()).toBe(16);
    expect((await db.faction.findUnique({ where: { name: 'Black Phytons' } }))?.leadership).toBe(
      '@Pythons | Thomas',
    );
    expect(await db.member.count()).toBe(0);
    expect(await db.sanction.count()).toBe(0);
    expect(await db.weeklyContribution.count()).toBe(0);
    expect(await db.user.count()).toBe(1);
  });
  it('rejects anonymous API calls and untrusted origins', async () => {
    expect((await request(app).get('/api/routes')).status).toBe(401);
    expect(
      (
        await request(app)
          .post('/api/auth/login')
          .set('Origin', 'https://untrusted.example')
          .send({ icName: 'Test Patron', password })
      ).status,
    ).toBe(403);
  });
  it('rejects wrong passwords with a generic message', async () => {
    const response = await admin
      .post('/api/auth/login')
      .set('Origin', origin)
      .send({ icName: 'Test Patron', password: 'wrong' });
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('LOGIN_FAILED');
  });
  it('logs in, sets private cookies, and enforces the first password change', async () => {
    const response = await admin
      .post('/api/auth/login')
      .set('Origin', origin)
      .send({ icName: 'Test Patron', password: process.env.INITIAL_ADMIN_PASSWORD });
    expect(response.status).toBe(200);
    csrf = response.body.csrfToken;
    expect(response.headers['set-cookie'][0]).toContain('HttpOnly');
    expect(response.headers['set-cookie'][0]).toContain('SameSite=Strict');
    expect((await admin.get('/api/routes')).body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
    const changed = await create('auth/change-password', {
      currentPassword: process.env.INITIAL_ADMIN_PASSWORD,
      newPassword: password,
    });
    expect(changed.status).toBe(200);
    csrf = changed.body.csrfToken;
    const me = await admin.get('/api/auth/me');
    expect(me.body.user.rank).toBe(12);
    expect(me.body.user.mustChangePassword).toBe(false);
    expect(me.body.user.passwordHash).toBeUndefined();
    const stored = await db.user.findFirstOrThrow({ where: { rankId: 12 } });
    expect(stored.passwordHash).toMatch(/^\$argon2id\$/);
    expect(await verifyPassword(stored.passwordHash, password)).toBe(true);
  });
  it('blocks missing CSRF and preserves the last leadership account', async () => {
    expect(
      (
        await admin
          .post('/api/routes')
          .set('Origin', origin)
          .send({ name: 'Blocked', location: 'Nowhere' })
      ).status,
    ).toBe(403);
    const user = await db.user.findFirstOrThrow();
    expect((await create(`users/${user.id}/disable`, {})).status).toBe(409);
    expect((await update(`users/${user.id}`, { rank: 1 })).status).toBe(409);
  });
});

describe('Accounts and permission matrix for ranks 1–12', () => {
  for (let rank = 1; rank <= 12; rank++) {
    it(`rank ${rank} (${ranks[rank - 1]}) receives precisely its permitted areas`, async () => {
      const name = `Test Rank ${rank}`;
      const created = await create('users', { icName: name, rank });
      expect(created.status).toBe(201);
      expect(created.body.initialPassword.length).toBeGreaterThanOrEqual(20);
      expect(created.body.user.passwordHash).toBeUndefined();
      const agent = request.agent(app);
      const login = await agent
        .post('/api/auth/login')
        .set('Origin', origin)
        .send({ icName: name, password: created.body.initialPassword });
      expect(login.status).toBe(200);
      const change = await agent
        .post('/api/auth/change-password')
        .set('Origin', origin)
        .set('X-CSRF-Token', login.body.csrfToken)
        .send({ currentPassword: created.body.initialPassword, newPassword: password });
      expect(change.status).toBe(200);
      actors[rank] = {
        agent,
        csrf: change.body.csrfToken,
        id: created.body.user.id,
        initialPassword: created.body.initialPassword,
        name,
      };
      for (const resource of resources) {
        const expected = resource.group === 'info' || (resource.group === 'leadership' ? rank >= 10 : rank >= 8);
        const result = await agent.get(`/api/${resource.key}`);
        expect(result.status, `${rank}: ${resource.key}`).toBe(expected ? 200 : 403);
      }
      expect((await agent.get('/api/users')).status).toBe(rank >= 10 ? 200 : 403);
      expect((await agent.get('/api/audit-logs')).status).toBe(rank >= 10 ? 200 : 403);
      const dashboard = await agent.get('/api/dashboard');
      if (rank < 8) expect(dashboard.body.counts).toEqual({});
      if (rank < 10) expect(dashboard.body.counts.factions).toBeUndefined();
    });
  }
  it('cannot escalate privileges through account creation or arbitrary fields', async () => {
    const warden = actors[8];
    expect(
      (
        await warden.agent
          .post('/api/users')
          .set('Origin', origin)
          .set('X-CSRF-Token', warden.csrf)
          .send({ icName: 'Unauthorized', rank: 12 })
      ).status,
    ).toBe(403);
    expect((await create('users', { icName: 'Invalid Rank', rank: 13 })).status).toBe(400);
    expect(
      (await create('routes', { name: 'Invalid', location: 'Port', createdBy: 'spoof' })).status,
    ).toBe(400);
  });
  it('rejects normalized duplicate names without exposing secrets', async () => {
    expect((await create('users', { icName: 'test rank 1', rank: 1 })).status).toBe(409);
  });
});

describe('Connected records, business rules and atomic audit trails', () => {
  it('creates and edits a route, validates its fields and records before/after snapshots', async () => {
    const response = await create('routes', {
      name: 'Test Hafen',
      location: 'Terminal 4',
      description: 'Test route',
    });
    expect(response.status).toBe(201);
    ids.routes = response.body.id;
    expect((await update(`routes/${ids.routes}`, { location: 'Terminal 5' })).status).toBe(200);
    const log = await db.auditLog.findFirstOrThrow({
      where: { action: 'ROUTE_UPDATE', entityId: ids.routes },
    });
    expect(log.beforeData).toMatchObject({ location: 'Terminal 4' });
    expect(log.afterData).toMatchObject({ location: 'Terminal 5' });
    const count = await db.auditLog.count();
    expect(
      (await create('families', { name: 'Invalid Family', routeId: randomUUID() })).status,
    ).toBe(404);
    expect(await db.auditLog.count()).toBe(count);
    expect((await create('routes', { name: ' ', location: '' })).status).toBe(400);
  });
  it('creates linked families, civilians, members and agreements', async () => {
    const family = await create('families', {
      name: 'Test Family',
      routeId: ids.routes,
      incomingAmount: 100000,
      outgoingAmount: 20000,
      ourShare: '20 %',
      theirShare: '80 %',
    });
    expect(family.status).toBe(201);
    ids.families = family.body.id;
    const civilian = await create('civilians', {
      name: 'Test Civilian',
      routeId: ids.routes,
      phone: '555-0101',
      activity: 'Übergabe',
    });
    expect(civilian.status).toBe(201);
    ids.civilians = civilian.body.id;
    const member = await create('members', { name: 'Test Member', rank: 6, userId: actors[6].id });
    expect(member.status).toBe(201);
    ids.members = member.body.id;
    const faction = await db.faction.findFirstOrThrow();
    ids.factions = faction.id;
    const agreement = await create('agreements', {
      name: 'Test Agreement',
      counterparty: 'Test Family',
      routeId: ids.routes,
      familyId: ids.families,
      factionId: ids.factions,
      amount: 100000,
    });
    expect(agreement.status).toBe(201);
    ids.agreements = agreement.body.id;
    expect(
      (await admin.get(`/api/families?routeId=${ids.routes}`)).body.items[0]._labels.routeId,
    ).toBe('Test Hafen');
    expect(
      (
        await create('agreements', {
          name: 'Invalid dates',
          counterparty: 'Test',
          startsAt: '2026-10-02',
          endsAt: '2026-10-01',
        })
      ).status,
    ).toBe(400);
  });
  for (const key of [
    'contacts',
    'warden-tasks',
    'money-tasks',
    'faction-contacts',
    'faction-businesses',
    'faction-information',
    'faction-routes',
    'sanction-catalog',
  ]) {
    it(`persists and edits ${key} with valid relations and history`, async () => {
      const resource = resources.find((r) => r.key === key)!;
      const input: Record<string, unknown> = { name: `Test ${key}` };
      for (const field of resource.fields) {
        if (field.kind === 'reference' && ids[field.ref!]) input[field.key] = ids[field.ref!];
        if (field.kind === 'date' && field.required) input[field.key] = '2026-10-01';
      }
      if (key === 'faction-information') input.value = 'Schwarzer Sultan RS';
      const created = await create(key, input);
      expect(created.status, JSON.stringify(created.body)).toBe(201);
      ids[key] = created.body.id;
      expect((await admin.get(`/api/${key}/${created.body.id}`)).status).toBe(200);
      expect(
        (await update(`${key}/${created.body.id}`, { notes: 'Updated test note' })).body.notes,
      ).toBe('Updated test note');
      expect((await admin.get(`/api/${key}/${created.body.id}/history`)).body.total).toBe(2);
    });
  }
  it('hides unauthorized foreign keys and protects private reference lists', async () => {
    const warden = actors[8];
    const record = await warden.agent.get(`/api/agreements/${ids.agreements}`);
    expect(record.status).toBe(200);
    expect(record.body.factionId).toBeUndefined();
    expect(record.body._labels.factionId).toBeUndefined();
    expect((await warden.agent.get('/api/options/factions')).status).toBe(403);
    const members = await warden.agent.get('/api/options/members');
    expect(members.status).toBe(200);
    expect(Object.keys(members.body[0]).sort()).toEqual(['id', 'name', 'rank']);
  });
  it('keeps removed leadership modules unavailable', async () => {
    for (const key of ['leadership-tasks', 'decisions', 'meetings', 'notes']) {
      expect((await admin.get(`/api/${key}`)).status).toBe(404);
      expect((await create(key, { name: 'Removed module' })).status).toBe(404);
    }
  });
  it('shares records and audit history between independently authenticated browsers', async () => {
    const secondBrowser = request.agent(app);
    const login = await secondBrowser.post('/api/auth/login').set('Origin', origin)
      .send({ icName: actors[10].name, password });
    expect(login.status).toBe(200);
    const route = await secondBrowser.get(`/api/routes/${ids.routes}`);
    expect(route.status).toBe(200);
    expect(route.body.location).toBe('Terminal 5');
    const history = await secondBrowser.get(`/api/routes/${ids.routes}/history`);
    expect(history.status).toBe(200);
    expect(history.body.items.some((entry: { action: string }) => entry.action === 'ROUTE_UPDATE')).toBe(true);
    expect((await secondBrowser.get('/api/auth/me')).body.user.rank).toBe(10);
  });
  it('persists partial sanction payments, rejects invalid payments, and settles only the remaining balance', async () => {
    const created = await create('sanctions', { memberId: ids.members, reason: 'Wochenabgabe nicht bezahlt', amount: 50000 });
    expect(created.status).toBe(201);
    expect(created.body.status).toBe('OFFEN');
    const path = `sanctions/${created.body.id}`;
    const partial = await create(`${path}/payment`, { amount: 20000 });
    expect(partial.status).toBe(200);
    expect((await actors[8].agent.get(`/api/${path}`)).body.outstanding).toBe('30000');
    expect((await create(`${path}/payment`, { amount: 30001 })).status).toBe(400);
    expect((await create(`${path}/payment`, { amount: 0 })).status).toBe(400);
    expect((await actors[1].agent.post(`/api/${path}/payment`).set('Origin', origin)
      .set('X-CSRF-Token', actors[1].csrf).send({ amount: 1 })).status).toBe(403);
    const settled = await Promise.all([create(`${path}/receive`, {}), create(`${path}/receive`, {})]);
    expect(settled.map((response) => response.status)).toEqual([200, 200]);
    const read = await actors[9].agent.get(`/api/${path}`);
    expect(read.body).toMatchObject({ outstanding: '0', received: '50000', status: 'BEZAHLT' });
    expect(read.body.completedAt).toBeTruthy();
    const payments = await db.sanctionPayment.findMany({ where: { sanctionId: created.body.id }, orderBy: { createdAt: 'asc' } });
    expect(payments.map((payment) => payment.amount.toString())).toEqual(['20000', '30000']);
    expect(await db.auditLog.count({ where: { entityId: created.body.id, action: 'SANCTION_PAID' } })).toBe(1);
  });
  it('calculates partial contribution payments and records only the new payment delta', async () => {
    const created = await create('contributions', {
      memberId: ids.members,
      week: 39,
      year: 2026,
      expected: 50000,
      received: 30000,
    });
    expect(created.status).toBe(201);
    ids.contributions = created.body.id;
    expect(created.body.status).toBe('TEILWEISE');
    expect(created.body.outstanding).toBe('20000');
    expect(created.body.rank).toBe(6);
    const result = await create(`contributions/${ids.contributions}/receive`, {});
    expect(result.status).toBe(200);
    expect(result.body.status).toBe('ERHALTEN');
    expect(result.body.receivedAt).toBeTruthy();
    expect(result.body.processedBy).toBe('Test Patron');
    const payments = await db.contributionPayment.findMany({
      where: { contributionId: ids.contributions },
      orderBy: { createdAt: 'asc' },
    });
    expect(payments.map((p) => p.amount.toString())).toEqual(['30000', '20000']);
    expect((await update(`contributions/${ids.contributions}`, { received: 60000 })).status).toBe(
      400,
    );
    expect(
      (
        await create('contributions', {
          memberId: ids.members,
          week: 39,
          year: 2026,
          expected: 50000,
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await db.auditLog.findMany({
          where: { entityId: ids.contributions, action: 'CONTRIBUTION_RECEIVED' },
        })
      ).length,
    ).toBe(1);
  });
  it('starts a new week, copies prior members and amounts, resets payments and rejects duplicate weeks', async () => {
    expect(
      (
        await create('contributions/new-week', {
          week: 40,
          year: 2026,
          expected: 100,
          copyPrevious: true,
        })
      ).status,
    ).toBe(201);
    const next = await db.weeklyContribution.findFirstOrThrow({ where: { week: 40, year: 2026 } });
    expect(next.received.toString()).toBe('0');
    expect(next.expected.toString()).toBe('50000');
    expect(next.status).toBe('OFFEN');
    expect(
      (await create('contributions/new-week', { week: 40, year: 2026, expected: 100 })).status,
    ).toBe(409);
    expect(
      (await create('contributions/new-week', { week: 53, year: 2025, expected: 100 })).status,
    ).toBe(400);
  });
  it('creates sanctions from catalogue references and marks them received atomically', async () => {
    const result = await create('sanctions', {
      name: 'Test Sanction',
      memberId: ids.members,
      catalogId: ids['sanction-catalog'],
      amount: 2500,
      dueAt: '2026-09-01',
    });
    expect(result.status).toBe(201);
    ids.sanctions = result.body.id;
    const paid = await create(`sanctions/${ids.sanctions}/receive`, {});
    expect(paid.status).toBe(200);
    expect(paid.body.status).toBe('BEZAHLT');
    expect(paid.body.completedAt).toBeTruthy();
    expect(
      await db.auditLog.count({ where: { entityId: ids.sanctions, action: 'SANCTION_PAID' } }),
    ).toBe(1);
  });
  it('supports search, filters, pagination and immutable audit history', async () => {
    const result = await admin.get('/api/factions?pageSize=3&page=2');
    expect(result.body.items).toHaveLength(3);
    expect(result.body.total).toBe(16);
    expect((await admin.get('/api/factions?q=Vagos')).body.items[0].name).toBe('Vagos');
    expect((await admin.get('/api/factions?hasContact=yes')).body.total).toBe(1);
    expect((await admin.get('/api/factions?hasBusiness=yes')).body.total).toBe(1);
    expect((await admin.get('/api/contributions?week=40&year=2026&status=OFFEN')).body.total).toBe(
      1,
    );
    expect(
      (await admin.get('/api/search?q=Hafen')).body.some(
        (item: { id: string }) => item.id === ids.routes,
      ),
    ).toBe(true);
    expect((await actors[1].agent.get('/api/search?q=Test')).body).toEqual([]);
    const logs = await admin.get(`/api/audit-logs?area=routes&entityId=${ids.routes}`);
    expect(logs.body.total).toBe(2);
    const loginLogs = await db.auditLog.findMany({ where: { area: 'users' } });
    expect(JSON.stringify(loginLogs)).not.toContain('argon2');
    await expect(
      db.auditLog.update({
        where: { id: logs.body.items[0].id },
        data: { description: 'Tampered' },
      }),
    ).rejects.toThrow();
  });
});

describe('Protected uploads and account lifecycle', () => {
  let attachmentId = '';
  it('validates magic bytes, strips image metadata, and protects downloads', async () => {
    const buffer = await sharp({
      create: { width: 32, height: 32, channels: 3, background: '#c6aa70' },
    })
      .png()
      .toBuffer();
    const upload = await admin
      .post(`/api/attachments/routes/${ids.routes}`)
      .set('Origin', origin)
      .set('X-CSRF-Token', csrf)
      .attach('file', buffer, { filename: 'route.png', contentType: 'image/png' });
    expect(upload.status).toBe(201);
    attachmentId = upload.body.id;
    expect(upload.body.mimeType).toBe('image/webp');
    expect(upload.body.filename).toBeUndefined();
    expect((await admin.get(`/api/attachments/${attachmentId}/file`)).status).toBe(200);
    expect((await actors[1].agent.get(`/api/attachments/${attachmentId}/file`)).status).toBe(403);
    expect((await request(app).get(`/api/attachments/${attachmentId}/file`)).status).toBe(401);
    const invalid = await admin
      .post(`/api/attachments/routes/${ids.routes}`)
      .set('Origin', origin)
      .set('X-CSRF-Token', csrf)
      .attach('file', Buffer.from('<script>bad</script>'), {
        filename: 'fake.png',
        contentType: 'image/png',
      });
    expect(invalid.status).toBe(400);
  });
  it('deletes individual images and retains the deletion history', async () => {
    expect(
      (
        await admin
          .delete(`/api/attachments/${attachmentId}`)
          .set('Origin', origin)
          .set('X-CSRF-Token', csrf)
      ).status,
    ).toBe(200);
    expect((await admin.get(`/api/attachments/${attachmentId}/file`)).status).toBe(404);
    expect(
      await db.auditLog.count({ where: { entityId: ids.routes, action: 'IMAGE_DELETE' } }),
    ).toBe(1);
  });
  it('grants explicit additional operational rights and revokes existing sessions', async () => {
    const actor = actors[2];
    expect((await update(`users/${actor.id}`, { permissions: ['routes.manage'] })).status).toBe(
      200,
    );
    expect((await actor.agent.get('/api/routes')).status).toBe(401);
    const login = await actor.agent
      .post('/api/auth/login')
      .set('Origin', origin)
      .send({ icName: actor.name, password });
    actor.csrf = login.body.csrfToken;
    expect((await actor.agent.get('/api/routes')).status).toBe(200);
    expect((await actor.agent.get('/api/sanctions')).status).toBe(403);
    expect((await update(`users/${actor.id}`, { permissions: ['accounts.manage'] })).status).toBe(
      400,
    );
  });
  it('resets passwords once, invalidates sessions, and rejects the old password', async () => {
    const actor = actors[3];
    const reset = await create(`users/${actor.id}/reset-password`, {});
    expect(reset.status).toBe(200);
    expect(reset.body.initialPassword).not.toBe(actor.initialPassword);
    expect((await actor.agent.get('/api/auth/me')).status).toBe(401);
    expect(
      (
        await actor.agent
          .post('/api/auth/login')
          .set('Origin', origin)
          .send({ icName: actor.name, password })
      ).status,
    ).toBe(401);
    expect(
      (
        await actor.agent
          .post('/api/auth/login')
          .set('Origin', origin)
          .send({ icName: actor.name, password: reset.body.initialPassword })
      ).status,
    ).toBe(200);
    const detail = await admin.get(`/api/users/${actor.id}`);
    expect(detail.body.initialPassword).toBeUndefined();
    expect(detail.body.passwordHash).toBeUndefined();
  });
  it('disables and enables accounts, changes ranks and terminates sessions', async () => {
    const actor = actors[4];
    expect((await create(`users/${actor.id}/disable`, {})).status).toBe(200);
    expect((await actor.agent.get('/api/auth/me')).status).toBe(401);
    expect(
      (
        await actor.agent
          .post('/api/auth/login')
          .set('Origin', origin)
          .send({ icName: actor.name, password })
      ).status,
    ).toBe(401);
    expect((await create(`users/${actor.id}/enable`, {})).status).toBe(200);
    expect((await update(`users/${actor.id}`, { rank: 8 })).status).toBe(200);
    expect(
      (
        await actor.agent
          .post('/api/auth/login')
          .set('Origin', origin)
          .send({ icName: actor.name, password })
      ).status,
    ).toBe(200);
    expect((await actor.agent.get('/api/routes')).status).toBe(200);
    expect((await create(`users/${actor.id}/revoke-sessions`, {})).status).toBe(200);
    expect((await actor.agent.get('/api/auth/me')).status).toBe(401);
  });
  it('archives a route, preserves history and blocks new assignments to it', async () => {
    expect(
      (
        await admin
          .delete(`/api/routes/${ids.routes}`)
          .set('Origin', origin)
          .set('X-CSRF-Token', csrf)
      ).status,
    ).toBe(200);
    expect((await admin.get(`/api/routes/${ids.routes}`)).status).toBe(404);
    expect(
      (await create('civilians', { name: 'Invalid Assignment', routeId: ids.routes })).status,
    ).toBe(404);
    expect(
      await db.auditLog.count({ where: { action: 'ROUTE_DELETE', entityId: ids.routes } }),
    ).toBe(1);
  });
  it('persists settings, serves them as defaults and shows the leadership notice', async () => {
    expect((await update('settings', { weeklyAmount: 75000, notice: 'Test notice' })).status).toBe(
      200,
    );
    expect((await actors[8].agent.get('/api/contributions/defaults')).body.weeklyAmount).toBe(
      '75000',
    );
    expect((await actors[1].agent.get('/api/dashboard')).body.notice).toBe('Test notice');
  });
  it('rejects malformed dates, fractional cents and invalid CSRF without server errors', async () => {
    expect((await create('sanctions', { memberId: ids.members, reason: 'Impossible date', dueAt: '2026-02-31' })).status).toBe(
      400,
    );
    expect((await update('settings', { weeklyAmount: 0.001, notice: '' })).status).toBe(400);
    expect(
      (
        await admin
          .post('/api/routes')
          .set('Origin', origin)
          .set('X-CSRF-Token', 'z'.repeat(64))
          .send({ name: 'Denied', location: 'Port' })
      ).status,
    ).toBe(403);
  });
  it('includes faction child histories and accurate counters without unrelated records', async () => {
    const faction = await admin.get(`/api/factions/${ids.factions}`);
    expect(faction.body._counts).toEqual({ contacts: 1, information: 1 });
    const history = await admin.get(`/api/factions/${ids.factions}/history`);
    expect(
      history.body.items.some((e: { action: string }) => e.action === 'FACTION_INFO_ADD'),
    ).toBe(true);
    expect(
      history.body.items.every((e: { action: string }) => !e.action.startsWith('CONTRIBUTION')),
    ).toBe(true);
  });
  it('does not book a payment twice under simultaneous receive requests', async () => {
    const next = await db.weeklyContribution.findFirstOrThrow({ where: { week: 40 } });
    const results = await Promise.all([
      create(`contributions/${next.id}/receive`, {}),
      create(`contributions/${next.id}/receive`, {}),
    ]);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    expect(await db.contributionPayment.count({ where: { contributionId: next.id } })).toBe(1);
    const filtered = await admin.get('/api/contributions?week=40');
    expect(filtered.body.summary).toEqual({
      expected: '50000',
      fulfilled: 100,
      weekTotal: 1,
      open: 0,
      completed: 1,
      outstanding: '0',
      received: '50000',
    });
  });
  it('serves real PDF documents as downloads and rejects MIME spoofing and oversize uploads', async () => {
    const parent = await create('routes', { name: 'Document Route', location: 'Archive' });
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF');
    const uploaded = await admin
      .post(`/api/attachments/routes/${parent.body.id}`)
      .set('Origin', origin)
      .set('X-CSRF-Token', csrf)
      .attach('file', pdf, { filename: 'document.pdf', contentType: 'application/pdf' });
    expect(uploaded.status).toBe(201);
    const download = await admin.get(`/api/attachments/${uploaded.body.id}/file`);
    expect(download.headers['content-disposition']).toContain('attachment;');
    const spoofed = await admin
      .post(`/api/attachments/routes/${parent.body.id}`)
      .set('Origin', origin)
      .set('X-CSRF-Token', csrf)
      .attach('file', pdf, { filename: 'photo.png', contentType: 'image/png' });
    expect(spoofed.status).toBe(400);
    const oversized = await admin
      .post(`/api/attachments/routes/${parent.body.id}`)
      .set('Origin', origin)
      .set('X-CSRF-Token', csrf)
      .attach('file', Buffer.alloc(10 * 1024 * 1024 + 1), {
        filename: 'large.png',
        contentType: 'image/png',
      });
    expect(oversized.status).toBe(400);
  });
  it('rolls back the business record if its audit insertion fails', async () => {
    await db.$executeRawUnsafe(
      `CREATE FUNCTION test_reject_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.description LIKE '%Audit rollback probe%' THEN RAISE EXCEPTION 'simulated audit failure'; END IF; RETURN NEW; END; $$`,
    );
    await db.$executeRawUnsafe(
      'CREATE TRIGGER test_audit_failure BEFORE INSERT ON "AuditLog" FOR EACH ROW EXECUTE FUNCTION test_reject_audit()',
    );
    try {
      const result = await create('routes', { name: 'Audit rollback probe', location: 'Port' });
      expect(result.status).toBe(500);
      expect(result.body.error.message).not.toContain('simulated');
      expect(await db.route.count({ where: { name: 'Audit rollback probe' } })).toBe(0);
    } finally {
      await db.$executeRawUnsafe('DROP TRIGGER test_audit_failure ON "AuditLog"');
      await db.$executeRawUnsafe('DROP FUNCTION test_reject_audit()');
    }
  });
  it('logs out and revokes the cookie session', async () => {
    expect((await create('auth/logout', {})).status).toBe(200);
    expect((await admin.get('/api/auth/me')).status).toBe(401);
    expect(await db.auditLog.count({ where: { action: 'LOGOUT' } })).toBe(1);
  });
});

import { afterAll, beforeAll, expect, it } from 'vitest';
import request from 'supertest';
import { Prisma } from '@prisma/client';
import sharp from 'sharp';
import { app } from '../server/src/app.js';
import { db } from '../server/src/database/client.js';
import { seed } from '../server/prisma/seed.js';
import { hashPassword } from '../server/src/auth/password.js';

const origin = 'http://localhost:5173';
const password = 'Focused-Test-Password-2026!';
const actors: { agent: ReturnType<typeof request.agent>; csrf: string; id: string }[] = [];
const samples: Record<string, object> = {
  'info-rules': { name: 'Respekt', description: 'Respektvoll miteinander umgehen.' },
  'info-vehicles': { availableFromRank: 6 },
  'info-properties': { postalCode: '1234' },
  'info-concept': { url: 'https://example.org/concept' },
};
const ids: Record<string, string> = {};
function write(rank: number, method: 'post' | 'patch' | 'delete', path: string, data: object = {}) {
  return actors[rank].agent[method](`/api/${path}`)
    .set('Origin', origin)
    .set('X-CSRF-Token', actors[rank].csrf)
    .send(data);
}
beforeAll(async () => {
  if (!new URL(process.env.DATABASE_URL!).pathname.endsWith('_test'))
    throw new Error('Unsafe database');
  await db.$executeRawUnsafe(
    `TRUNCATE TABLE ${Prisma.dmmf.datamodel.models.map((m) => `"${m.dbName ?? m.name}"`).join(', ')} RESTART IDENTITY CASCADE`,
  );
  await seed();
  const passwordHash = await hashPassword(password);
  for (let rank = 1; rank <= 12; rank++) {
    const icName = `Focused Rank ${rank}`;
    const user = await db.user.create({
      data: {
        icName,
        normalizedName: icName.toLowerCase(),
        rankId: rank,
        passwordHash,
        mustChangePassword: false,
      },
    });
    const agent = request.agent(app);
    const login = await agent
      .post('/api/auth/login')
      .set('Origin', origin)
      .send({ icName, password });
    expect(login.status).toBe(200);
    actors[rank] = { agent, csrf: login.body.csrfToken, id: user.id };
  }
  for (const [key, body] of Object.entries(samples)) {
    const result = await write(10, 'post', key, body);
    expect(result.status, JSON.stringify(result.body)).toBe(201);
    ids[key] = result.body.id;
  }
});
afterAll(() => db.$disconnect());

it('initializes exactly three fixed chats idempotently; protects anonymous requests', async () => {
  await seed();
  expect(await db.chatChannel.count()).toBe(3);
  expect((await request(app).get('/api/chats')).status).toBe(401);
  expect((await request(app).get('/api/member-info/sanctions')).status).toBe(401);
});
for (let rank = 1; rank <= 12; rank++) {
  it(`enforces chat read/write and member information read/manage for rank ${rank}`, async () => {
    const channels = await actors[rank].agent.get('/api/chats');
    const expected = [
      'GENERAL',
      ...(rank >= 8 ? ['MANAGEMENT'] : []),
      ...(rank >= 10 ? ['LEADERSHIP'] : []),
    ];
    expect(channels.body.map((c: { key: string }) => c.key).sort()).toEqual(expected.sort());
    const all = await db.chatChannel.findMany();
    for (const channel of all) {
      const allowed = expected.includes(channel.key);
      expect(
        (await actors[rank].agent.get(`/api/chats/${channel.key.toLowerCase()}/messages`)).status,
      ).toBe(allowed ? 200 : 403);
      expect((await actors[rank].agent.get(`/api/chats/${channel.id}/messages`)).status).toBe(
        allowed ? 200 : 403,
      );
      expect(
        (await write(rank, 'post', `chats/${channel.key}/messages`, { content: `Rang ${rank}` }))
          .status,
      ).toBe(allowed ? 201 : 403);
    }
    for (const [key, body] of Object.entries(samples)) {
      expect((await actors[rank].agent.get(`/api/${key}`)).status).toBe(200);
      const made = await write(rank, 'post', key, body);
      expect(made.status).toBe(rank >= 10 ? 201 : 403);
      const id = rank >= 10 ? made.body.id : ids[key];
      expect((await write(rank, 'patch', `${key}/${id}`, body)).status).toBe(
        rank >= 10 ? 200 : 403,
      );
      expect((await write(rank, 'delete', `${key}/${id}`)).status).toBe(rank >= 10 ? 200 : 403);
    }
  });
}
it('does not revive retired channels through explicit route permissions', async () => {
  for (const key of ['ROUTES', 'SANCTIONS']) await db.chatChannel.create({ data: { key, name: key, description: 'Archived' } });
  await db.userPermission.create({ data: { userId: actors[3].id, permissionName: 'routes.view' } });
  const chats = await actors[3].agent.get('/api/chats');
  expect(chats.body.map((c: { key: string }) => c.key)).toEqual(['GENERAL']);
  expect(
    (await write(3, 'post', 'chats/routes/messages', { content: 'Routenfreigabe' })).status,
  ).toBe(403);
  expect((await actors[12].agent.get('/api/chats/routes/messages')).status).toBe(403);
  expect((await actors[12].agent.get('/api/chats/sanctions/messages')).status).toBe(403);
  expect((await write(3, 'post', 'info-rules', samples['info-rules'])).status).toBe(403);
  await db.userPermission.deleteMany({ where: { userId: actors[3].id } });
});
it('persists messages without audit noise, paginates ties, validates cursors and content', async () => {
  const auditBefore = await db.auditLog.count();
  const sent = await write(1, 'post', 'chats/general/messages', {
    content: '<script>plain text</script>\nZweite Zeile',
  });
  expect(sent.status).toBe(201);
  expect((await db.chatMessage.findUniqueOrThrow({ where: { id: sent.body.id } })).content).toBe(
    '<script>plain text</script>\nZweite Zeile',
  );
  expect(sent.body.author).toMatchObject({
    icName: 'Focused Rank 1',
    rankId: 1,
    rank: { name: 'Initiate' },
  });
  expect(sent.body.author.passwordHash).toBeUndefined();
  const otherBrowser = await actors[2].agent.get('/api/chats/general/messages');
  expect(otherBrowser.body.items.some((message: { id: string }) => message.id === sent.body.id)).toBe(true);
  expect(await db.auditLog.count()).toBe(auditBefore);
  for (const content of [' ', 'x'.repeat(4001)])
    expect((await write(1, 'post', 'chats/general/messages', { content })).status).toBe(400);
  const channel = await db.chatChannel.findUniqueOrThrow({ where: { key: 'GENERAL' } });
  await db.chatMessage.createMany({
    data: Array.from({ length: 55 }, (_, i) => ({
      channelId: channel.id,
      authorId: actors[1].id,
      content: `Page ${i}`,
      createdAt: new Date('2020-01-01T12:00:00Z'),
    })),
  });
  const first = await actors[1].agent.get('/api/chats/general/messages');
  const second = await actors[1].agent.get(
    `/api/chats/general/messages?before=${first.body.nextCursor}`,
  );
  expect(first.body.items).toHaveLength(50);
  expect(new Set([...first.body.items, ...second.body.items].map((m) => m.id)).size).toBe(
    await db.chatMessage.count({ where: { channelId: channel.id } }),
  );
  const newMessage = await write(1, 'post', 'chats/general/messages', {
    content: 'Neue Nachricht',
  });
  const after = await actors[1].agent.get(
    `/api/chats/general/messages?after=${first.body.items.at(-1).id}`,
  );
  expect(after.body.items.map((m: { id: string }) => m.id)).toContain(newMessage.body.id);
  const privateMessage = await db.chatMessage.findFirstOrThrow({
    where: { channel: { key: 'LEADERSHIP' } },
  });
  expect(
    (await actors[1].agent.get(`/api/chats/general/messages?before=${privateMessage.id}`)).status,
  ).toBe(400);
  expect(
    (
      await actors[1].agent
        .post('/api/chats/general/messages')
        .set('Origin', origin)
        .send({ content: 'No CSRF' })
    ).status,
  ).toBe(403);
});
it('filters draft rules and exposes only the active shared sanction catalogue', async () => {
  for (const key of ['info-rules']) {
    const draft = await write(10, 'post', key, {
      ...samples[key],
      name: 'Entwurf Geheim',
      status: 'ENTWURF',
    });
    expect(draft.status).toBe(201);
    expect(
      (await actors[4].agent.get(`/api/${key}?status=ENTWURF`)).body.items.every(
        (r: { status: string }) => r.status === 'AKTIV',
      ),
    ).toBe(true);
    expect((await actors[4].agent.get(`/api/${key}/${draft.body.id}`)).status).toBe(404);
    expect((await actors[4].agent.get(`/api/options/${key}?q=Entwurf`)).body).toEqual([]);
    expect((await actors[8].agent.get(`/api/${key}/${draft.body.id}`)).status).toBe(404);
    expect((await actors[10].agent.get(`/api/${key}/${draft.body.id}`)).status).toBe(200);
  }
  const publicEntry = await write(9, 'post', 'sanction-catalog', {
    name: 'Abgabe fehlt',
    amount: 50000,
    notes: 'Interne Notiz',
  });
  await write(9, 'post', 'sanction-catalog', { name: 'Inaktiver Eintrag', status: 'INAKTIV' });
  const result = await actors[1].agent.get('/api/member-info/sanctions');
  expect(result.body.total).toBe(1);
  expect(result.body.items[0]).toMatchObject({ id: publicEntry.body.id, amount: '50000' });
  expect(result.body.items[0].notes).toBeUndefined();
  expect((await actors[1].agent.get('/api/sanction-catalog')).status).toBe(403);
  expect(await db.auditLog.count({ where: { area: 'info-rules' } })).toBeGreaterThan(0);
  for (const url of [
    'javascript:alert(1)',
    'data:text/html,test',
    'ftp://example.org',
    'https://user:pass@example.org',
  ])
    expect((await write(10, 'patch', `info-concept/${ids['info-concept']}`, { url })).status).toBe(
      400,
    );
});
it('reuses protected uploads and the audit trail for vehicles and properties', async () => {
  const image = await sharp({
    create: { width: 20, height: 20, channels: 3, background: '#c6aa70' },
  })
    .png()
    .toBuffer();
  for (const key of ['info-vehicles', 'info-properties']) {
    const upload = (rank: number) =>
      actors[rank].agent
        .post(`/api/attachments/${key}/${ids[key]}`)
        .set('Origin', origin)
        .set('X-CSRF-Token', actors[rank].csrf)
        .attach('file', image, { filename: 'test.png', contentType: 'image/png' });
    expect((await upload(4)).status).toBe(403);
    expect((await upload(8)).status).toBe(403);
    const result = await upload(10);
    expect(result.status).toBe(201);
    expect((await actors[1].agent.get(`/api/attachments/${result.body.id}/file`)).status).toBe(200);
    expect((await write(4, 'delete', `attachments/${result.body.id}`)).status).toBe(403);
    expect((await write(9, 'delete', `attachments/${result.body.id}`)).status).toBe(403);
    expect((await write(10, 'delete', `attachments/${result.body.id}`)).status).toBe(200);
    expect(
      await db.auditLog.count({
        where: { entityId: ids[key], action: { in: ['IMAGE_UPLOAD', 'IMAGE_DELETE'] } },
      }),
    ).toBe(2);
  }
});
it('returns only route-related statistics and activities for the Warden overview', async () => {
  await write(8, 'post', 'routes', { name: 'Hafen Prüfung', location: 'Hafen' });
  await write(8, 'post', 'warden-tasks', { name: 'Route kontrollieren' });
  await write(9, 'post', 'money-tasks', { name: 'Nicht auf Routenübersicht' });
  const result = await actors[12].agent.get('/api/dashboard?area=warden');
  expect(result.status).toBe(200);
  expect(result.body.financial).toBeUndefined();
  expect(result.body.sanctions).toBeUndefined();
  expect(result.body.counts.contributions).toBeUndefined();
  expect(result.body.notice).toBe('');
  expect(result.body.activities.length).toBeGreaterThan(0);
  expect(
    result.body.activities.every((a: { area: string }) =>
      ['routes', 'warden-tasks'].includes(a.area),
    ),
  ).toBe(true);
  expect(result.body.tasks.every((t: { area: string }) => t.area === 'warden-tasks')).toBe(true);
  expect(result.body.recentRoutes[0].name).toBe('Hafen Prüfung');
});
it('rechecks active account status and changed ranks for every chat request', async () => {
  await db.user.update({ where: { id: actors[8].id }, data: { rankId: 4 } });
  expect((await actors[8].agent.get('/api/chats/management/messages')).status).toBe(403);
  expect((await write(8, 'post', 'info-rules', samples['info-rules'])).status).toBe(403);
  await db.user.update({ where: { id: actors[8].id }, data: { status: 'INAKTIV' } });
  expect((await actors[8].agent.get('/api/chats/general/messages')).status).toBe(401);
  expect((await write(8, 'post', 'chats/general/messages', { content: 'Blocked' })).status).toBe(
    401,
  );
});

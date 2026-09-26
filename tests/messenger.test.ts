import { beforeAll, afterAll, expect, it } from 'vitest';
import request from 'supertest';
import { Prisma } from '@prisma/client';
import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { app } from '../server/src/app.js';
import { db } from '../server/src/database/client.js';
import { seed } from '../server/prisma/seed.js';
import { hashPassword } from '../server/src/auth/password.js';
import { resourceSchema } from '../shared/validation.js';
import { resourceMap } from '../shared/resources.js';

const origin = 'http://localhost:5173';
const actors: Record<
  number,
  { agent: ReturnType<typeof request.agent>; csrf: string; id: string; memberId: string }
> = {};
let direct = '';
let noAccount = '';
let image: Buffer;
let audio: Buffer;
const write = (rank: number, path: string, data: object) =>
  actors[rank].agent
    .post(`/api/${path}`)
    .set('Origin', origin)
    .set('X-CSRF-Token', actors[rank].csrf)
    .send(data);
const upload = (
  rank: number,
  channel: string,
  buffer: Buffer,
  filename: string,
  contentType: string,
) =>
  actors[rank].agent
    .post(`/api/chats/${channel}/messages`)
    .set('Origin', origin)
    .set('X-CSRF-Token', actors[rank].csrf)
    .field('content', 'Text mit Medium')
    .attach('file', buffer, { filename, contentType });
beforeAll(async () => {
  if (!new URL(process.env.DATABASE_URL!).pathname.endsWith('_test'))
    throw new Error('Unsafe database');
  await db.$executeRawUnsafe(
    `TRUNCATE TABLE ${Prisma.dmmf.datamodel.models.map((m) => `"${m.dbName ?? m.name}"`).join(', ')} RESTART IDENTITY CASCADE`,
  );
  await seed();
  const password = 'Messenger-Test-Password!';
  const passwordHash = await hashPassword(password);
  for (const rank of [1, 3, 7, 8, 10, 12]) {
    const user = await db.user.create({
      data: {
        icName: `Messenger ${rank}`,
        normalizedName: `messenger ${rank}`,
        rankId: rank,
        passwordHash,
        mustChangePassword: false,
      },
    });
    const member = await db.member.create({
      data: {
        name: `Member ${rank}`,
        rank,
        userId: user.id,
        phone: 'PRIVATE PHONE',
        notes: 'PRIVATE NOTE',
      },
    });
    const agent = request.agent(app);
    const login = await agent
      .post('/api/auth/login')
      .set('Origin', origin)
      .send({ icName: user.icName, password });
    expect(login.status).toBe(200);
    actors[rank] = { agent, csrf: login.body.csrfToken, id: user.id, memberId: member.id };
  }
  noAccount = (await db.member.create({ data: { name: 'Without account' } })).id;
  image = await sharp({ create: { width: 30, height: 30, channels: 3, background: '#c6aa70' } })
    .png()
    .toBuffer();
  audio = Buffer.alloc(1644);
  audio.write('RIFF');
  audio.writeUInt32LE(audio.length - 8, 4);
  audio.write('WAVEfmt ', 8);
  audio.writeUInt32LE(16, 16);
  audio.writeUInt16LE(1, 20);
  audio.writeUInt16LE(1, 22);
  audio.writeUInt32LE(8000, 24);
  audio.writeUInt32LE(16000, 28);
  audio.writeUInt16LE(2, 32);
  audio.writeUInt16LE(16, 34);
  audio.write('data', 36);
  audio.writeUInt32LE(1600, 40);
});
afterAll(() => db.$disconnect());

for (const rank of [1, 8, 10, 12])
  it(`rank ${rank}: directory privacy, group access and administrative separation`, async () => {
    const directory = await actors[rank].agent.get(
      '/api/member-info/members?page=1&path=member-info%2Fmembers',
    );
    expect(directory.status).toBe(200);
    expect(directory.body.total).toBe(await db.member.count({ where: { deletedAt: null } }));
    const peer = directory.body.items.find((m: { id: string }) => m.id === actors[8].memberId);
    expect(peer).toMatchObject({ name: 'Member 8', rank: 8, rankName: 'Warden', status: 'AKTIV' });
    for (const key of ['phone', 'notes', 'user', 'userId', 'passwordHash'])
      expect(peer[key]).toBeUndefined();
    expect(directory.body.items.find((m: { id: string }) => m.id === noAccount)).toMatchObject({
      canMessage: false,
      accessLabel: 'Kein Konto verknüpft',
    });
    expect((await write(rank, 'members', { name: `New member ${rank}` })).status).toBe(
      rank >= 10 ? 201 : 403,
    );
    for (const [key, minimum] of [
      ['general', 1],
      ['management', 8],
      ['leadership', 10],
    ] as const) {
      expect(
        (await actors[rank].agent.get(`/api/chats/${key}/messages?path=chats%2F${key}%2Fmessages`))
          .status,
      ).toBe(rank >= minimum ? 200 : 403);
      expect((await write(rank, `chats/${key}/messages`, { content: `Text ${rank}` })).status).toBe(
        rank >= minimum ? 201 : 403,
      );
    }
  });

it('creates one conversation per user pair under concurrent and reverse requests', async () => {
  const responses = await Promise.all(
    Array.from({ length: 5 }, () => write(1, 'chats/direct', { memberId: actors[8].memberId })),
  );
  for (const response of responses)
    expect(response.status, JSON.stringify(response.body)).toBe(200);
  direct = responses[0].body.id;
  expect(new Set(responses.map((r) => r.body.id)).size).toBe(1);
  expect((await write(8, 'chats/direct', { memberId: actors[1].memberId })).body.id).toBe(direct);
  expect(await db.chatChannel.count({ where: { kind: 'DIRECT' } })).toBe(1);
  expect(await db.chatParticipant.count({ where: { channelId: direct } })).toBe(2);
  expect((await write(1, 'chats/direct', { memberId: noAccount })).status).toBe(409);
  expect((await write(1, 'chats/direct', { memberId: actors[1].memberId })).status).toBe(400);
});

it('persists bilateral DMs, blocks outsiders including administrators and keeps messages out of audit', async () => {
  const before = await db.auditLog.count();
  const message = await write(1, `chats/${direct}/messages`, {
    content: '<script>alert(1)</script>',
  });
  expect(message.status).toBe(201);
  for (const rank of [1, 8]) {
    const history = await actors[rank].agent.get(`/api/chats/${direct}/messages`);
    expect(history.body.items[0].id).toBe(message.body.id);
    expect(
      (await actors[rank].agent.get('/api/chats/inbox')).body.items.some(
        (c: { id: string }) => c.id === direct,
      ),
    ).toBe(true);
  }
  for (const rank of [10, 12]) {
    expect((await actors[rank].agent.get(`/api/chats/${direct}/messages`)).status).toBe(403);
    expect((await write(rank, `chats/${direct}/messages`, { content: 'intrusion' })).status).toBe(
      403,
    );
    expect((await write(rank, `chats/${direct}/read`, { messageId: message.body.id })).status).toBe(
      403,
    );
    expect(
      (await actors[rank].agent.get('/api/chats/inbox')).body.items.some(
        (c: { id: string }) => c.id === direct,
      ),
    ).toBe(false);
    expect(
      (await actors[rank].agent.get('/api/chats/events?after=0')).body.items.some(
        (c: { channelId: string }) => c.channelId === direct,
      ),
    ).toBe(false);
  }
  expect(await db.auditLog.count()).toBe(before);
});

it('persists monotonic read state without losing incoming events when reads race polling', async () => {
  const baseline = await actors[8].agent.get('/api/chats/events');
  expect(baseline.body.items).toEqual([]);
  const sent = await write(1, `chats/${direct}/messages`, { content: 'New unread' });
  const sent2 = await write(1, `chats/${direct}/messages`, { content: 'Newest unread' });
  const query = `/api/chats/events?after=${baseline.body.cursor}&path=chats%2Fevents`;
  expect((await actors[8].agent.get(query)).body.items.map((m: { id: string }) => m.id)).toEqual([
    sent.body.id,
    sent2.body.id,
  ]);
  expect((await actors[1].agent.get(query)).body.items).toEqual([]);
  const unread = (await actors[8].agent.get('/api/chats/inbox')).body.items.find(
    (c: { id: string }) => c.id === direct,
  ).unread;
  expect(unread).toBe(3);
  expect((await write(8, `chats/${direct}/read`, { messageId: sent2.body.id })).status).toBe(200);
  await write(8, `chats/${direct}/read`, { messageId: sent.body.id });
  expect(
    (await actors[8].agent.get('/api/chats/inbox')).body.items.find(
      (c: { id: string }) => c.id === direct,
    ).unread,
  ).toBe(0);
  expect((await actors[8].agent.get(query)).body.items.map((m: { id: string }) => m.id)).toEqual([sent.body.id, sent2.body.id]);
  expect(
    (
      await db.chatParticipant.findUniqueOrThrow({
        where: { channelId_userId: { channelId: direct, userId: actors[8].id } },
      })
    ).lastReadSequence,
  ).toBe(sent2.body.sequence);
  expect((await write(8, 'chats/general/read', { messageId: sent.body.id })).status).toBe(400);
  const preference = await actors[8].agent
    .patch('/api/chats/preferences')
    .set('Origin', origin)
    .set('X-CSRF-Token', actors[8].csrf)
    .send({ messageSound: false });
  expect(preference.body.messageSound).toBe(false);
  expect((await actors[8].agent.get('/api/chats/preferences')).body.messageSound).toBe(false);
});

for (const channel of ['general', 'management', 'leadership', 'direct'])
  it(`supports protected image/audio + text in ${channel}`, async () => {
    const key = channel === 'direct' ? direct : channel;
    const rank = channel === 'direct' ? 1 : 12;
    for (const [buffer, filename, mime, kind] of [
      [image, 'picture.png', 'image/png', 'IMAGE'],
      [audio, 'voice.wav', 'audio/wav', 'AUDIO'],
    ] as const) {
      const sent = await upload(rank, key, buffer, filename, mime);
      expect(sent.status, JSON.stringify(sent.body)).toBe(201);
      expect(sent.body).toMatchObject({ content: 'Text mit Medium', attachment: { kind } });
      expect(sent.body.attachment.filename).toBeUndefined();
      const url = `/api/chats/attachments/${sent.body.attachment.id}/file`;
      const first = await actors[rank].agent.get(url);
      expect(first.status).toBe(200);
      expect(first.headers['cache-control']).toBe('private, no-cache');
      expect((await actors[rank].agent.get(url).set('If-None-Match', first.headers.etag)).status).toBe(304);
      expect((await request(app).get(url).set('If-None-Match', first.headers.etag)).status).toBe(401);
      if (channel === 'direct') expect((await actors[12].agent.get(url).set('If-None-Match', first.headers.etag)).status).toBe(403);
      expect((await actors[rank].agent.get(url).set('Range', 'bytes=0-15')).status).toBe(206);
      expect((await actors[rank].agent.get(url).set('Range', 'bytes=999999999-')).status).toBe(416);
      expect((await request(app).get(url)).status).toBe(401);
      if (channel === 'direct') expect((await actors[12].agent.get(url)).status).toBe(403);
      else if (channel !== 'general') expect((await actors[1].agent.get(url)).status).toBe(403);
    }
  });

it('accepts media-only messages, rejects empty messages', async () => {
  for (const [buffer, filename, mime] of [
    [image, 'image.png', 'image/png'],
    [audio, 'audio.wav', 'audio/wav'],
  ] as const) {
    const response = await actors[1].agent
      .post('/api/chats/general/messages')
      .set('Origin', origin)
      .set('X-CSRF-Token', actors[1].csrf)
      .attach('file', buffer, { filename, contentType: mime });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    expect(response.body.content).toBe('');
  }
  expect((await write(1, 'chats/general/messages', { content: '   ' })).status).toBe(400);
});

it('rejects forged media, disallowed types, excess size, CSRF and missing permission', async () => {
  for (const [bytes, filename, mime] of [
    [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 'truncated.png', 'image/png'],
    [[0x1a, 0x45, 0xdf, 0xa3], 'truncated.webm', 'audio/webm'],
  ] as const)
    expect((await upload(1, 'general', Buffer.from(bytes), filename, mime)).status).toBe(400);
  for (const [filename, mime] of [
    ['fake.png', 'image/png'],
    ['fake.webm', 'audio/webm'],
    ['evil.svg', 'image/svg+xml'],
    ['doc.pdf', 'application/pdf'],
  ]) {
    expect(
      (await upload(1, 'general', Buffer.from('not a real file'), filename, mime)).status,
    ).toBe(400);
  }
  expect(
    (await upload(1, 'general', Buffer.alloc(4 * 1024 * 1024 + 1), 'large.wav', 'audio/wav'))
      .status,
  ).toBe(400);
  expect((await upload(1, 'leadership', image, 'picture.png', 'image/png')).status).toBe(403);
  expect(
    (
      await actors[1].agent
        .post('/api/chats/general/messages')
        .set('Origin', origin)
        .attach('file', image, { filename: 'picture.png', contentType: 'image/png' })
    ).status,
  ).toBe(403);
});

for (const key of ['contributions', 'sanctions', 'members', 'families', 'civilians'])
  it(`${key}: required references stay required; optional blank/null/undefined/valid UUID accepted`, async () => {
    const schema = resourceSchema(resourceMap[key], true);
    for (const field of resourceMap[key].fields.filter((f) => f.kind === 'reference')) {
      expect(schema.safeParse({ [field.key]: randomUUID() }).success).toBe(true);
      expect(schema.safeParse({ [field.key]: 'invalid-uuid' }).success).toBe(false);
      for (const value of ['', null, undefined])
        expect(schema.safeParse({ [field.key]: value }).success).toBe(
          !field.required || value === undefined,
        );
      if (!field.required) expect(schema.safeParse({ [field.key]: '  ' }).success).toBe(true);
    }
    for (const target of new Set(
      resourceMap[key].fields.filter((f) => f.kind === 'reference').map((f) => f.ref),
    )) {
      const options = await actors[12].agent.get(
        `/api/options/${target}?page=1&path=options%2F${target}`,
      );
      expect(options.status, JSON.stringify(options.body)).toBe(200);
    }
  });

it('creates and clears optional references through actual form APIs', async () => {
  for (const [key, field] of [
    ['members', 'userId'],
    ['families', 'routeId'],
    ['civilians', 'routeId'],
  ]) {
    for (const value of ['', null, undefined])
      expect((await write(12, key, { name: `Empty ${key}`, [field]: value })).status).toBe(201);
    expect((await write(12, key, { name: 'Invalid', [field]: 'invalid' })).status).toBe(400);
  }
  expect(
    (await write(12, 'contributions', { memberId: actors[1].memberId, week: 30, year: 2026 }))
      .status,
  ).toBe(201);
  expect(
    (
      await write(12, 'sanctions', {
        memberId: actors[1].memberId,
        catalogId: '',
        reason: 'Example',
      })
    ).status,
  ).toBe(201);
  for (const key of ['contributions', 'sanctions'])
    expect((await write(12, key, { memberId: '', week: 30, year: 2026 })).status).toBe(400);
});

it('retired resources keep stored data but are unavailable as normal endpoints', async () => {
  const legacy = await db.routeRule.create({ data: { name: 'Preserved rule' } });
  for (const key of ['route-rules', 'clothing'])
    expect((await actors[12].agent.get(`/api/${key}`)).status).toBe(404);
  expect(await db.routeRule.findUnique({ where: { id: legacy.id } })).not.toBeNull();
});

for (const [sender, recipient] of [
  [1, 12],
  [7, 3],
])
  it(`DM ${sender} ↔ ${recipient}: no management permission needed, shared inbox, media and unread`, async () => {
    for (const [viewer, peer] of [
      [sender, recipient],
      [recipient, sender],
    ]) {
      const directory = await actors[viewer].agent.get('/api/member-info/members?q=Member');
      expect(directory.status).toBe(200);
      expect(
        directory.body.items.find((m: { id: string }) => m.id === actors[peer].memberId),
      ).toMatchObject({ canMessage: true, accessLabel: 'Verfügbar' });
    }
    const created = await write(sender, 'chats/direct', { memberId: actors[recipient].memberId });
    expect(created.status).toBe(200);
    const channel = created.body.id;
    expect(
      (await write(recipient, 'chats/direct', { memberId: actors[sender].memberId })).body.id,
    ).toBe(channel);
    const baseline = await actors[recipient].agent.get('/api/chats/events');
    const text = await write(sender, `chats/${channel}/messages`, { content: 'Rangunabhängig' });
    expect(text.status).toBe(201);
    let lastId = text.body.id;
    for (const [buffer, filename, mime] of [
      [image, 'picture.png', 'image/png'],
      [audio, 'voice.wav', 'audio/wav'],
    ] as const) {
      const media = await upload(sender, channel, buffer, filename, mime);
      expect(media.status).toBe(201);
      lastId = media.body.id;
      const path = `/api/chats/attachments/${media.body.attachment.id}/file`;
      expect((await actors[recipient].agent.get(path)).status).toBe(200);
      expect((await actors[10].agent.get(path)).status).toBe(403);
    }
    for (const [viewer, unread] of [
      [sender, 0],
      [recipient, 3],
    ]) {
      const inbox = await actors[viewer].agent.get('/api/chats/inbox');
      expect(inbox.body.items.find((c: { id: string }) => c.id === channel)).toMatchObject({
        kind: 'DIRECT',
        available: true,
        unread,
      });
    }
    const events = `/api/chats/events?after=${baseline.body.cursor}`;
    expect((await actors[recipient].agent.get(events)).body.items).toHaveLength(3);
    expect((await actors[sender].agent.get(events)).body.items).toEqual([]);
    expect((await actors[10].agent.get(`/api/chats/${channel}/messages`)).status).toBe(403);
    expect((await write(recipient, `chats/${channel}/read`, { messageId: lastId })).status).toBe(
      200,
    );
    expect(
      (await actors[recipient].agent.get('/api/chats/inbox')).body.items.find(
        (c: { id: string }) => c.id === channel,
      ).unread,
    ).toBe(0);
    expect((await actors[recipient].agent.get(events)).body.items).toHaveLength(3);
    expect(
      (await write(recipient, `chats/${channel}/messages`, { content: 'Antwort' })).status,
    ).toBe(201);
  });

it('a real account link enables messaging; inactive, missing and self accounts stay distinct', async () => {
  const member = await db.member.create({ data: { name: 'Link test member', rank: 7 } });
  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { id: actors[7].id } });
  const user = await db.user.create({
    data: {
      icName: member.name,
      normalizedName: member.name.toLowerCase(),
      rankId: 7,
      passwordHash,
      mustChangePassword: false,
    },
  });
  const directoryEntry = async () => {
    const response = await actors[1].agent.get('/api/member-info/members?q=Link%20test');
    expect(response.status).toBe(200);
    return response.body.items.find((m: { id: string }) => m.id === member.id);
  };
  // Equal names do not prove identity. Only the explicit Member.userId link permits contact.
  expect(await directoryEntry()).toMatchObject({
    canMessage: false,
    accessLabel: 'Kein Konto verknüpft',
  });
  const missing = await write(1, 'chats/direct', { memberId: member.id });
  expect(missing.status).toBe(409);
  expect(missing.body.error.message).toContain('kein Benutzerkonto verknüpft');
  const link = await actors[12].agent
    .patch(`/api/members/${member.id}`)
    .set('Origin', origin)
    .set('X-CSRF-Token', actors[12].csrf)
    .send({ userId: user.id });
  expect(link.status, JSON.stringify(link.body)).toBe(200);
  expect(await directoryEntry()).toMatchObject({ canMessage: true, accessLabel: 'Verfügbar' });
  const chat = await write(1, 'chats/direct', { memberId: member.id });
  expect(chat.status).toBe(200);
  expect((await write(1, 'chats/direct', { memberId: member.id })).body.id).toBe(chat.body.id);
  await db.user.update({ where: { id: user.id }, data: { status: 'INAKTIV' } });
  expect(await directoryEntry()).toMatchObject({
    canMessage: false,
    accessLabel: 'Zugang deaktiviert',
  });
  const disabled = await write(1, 'chats/direct', { memberId: member.id });
  expect(disabled.status).toBe(409);
  expect(disabled.body.error.message).toContain('deaktiviert');
  await db.user.update({ where: { id: user.id }, data: { status: 'AKTIV' } });
  expect((await write(1, 'chats/direct', { memberId: member.id })).body.id).toBe(chat.body.id);
  const own = await actors[7].agent.get('/api/member-info/members?q=Member%207');
  expect(own.body.items.find((m: { id: string }) => m.id === actors[7].memberId)).toMatchObject({
    canMessage: false,
    accessLabel: 'Du',
  });
  expect((await write(1, 'chats/direct', { memberId: randomUUID() })).status).toBe(404);
});

it('rechecks disabled accounts for sends, reads, inbox, directory and media', async () => {
  await db.user.update({ where: { id: actors[8].id }, data: { status: 'INAKTIV' } });
  expect((await write(1, `chats/${direct}/messages`, { content: 'Disabled peer' })).status).toBe(
    409,
  );
  expect((await write(1, 'chats/direct', { memberId: actors[8].memberId })).status).toBe(409);
  expect((await write(8, 'chats/general/messages', { content: 'Disabled sender' })).status).toBe(
    401,
  );
  for (const path of [
    'chats/inbox',
    'chats/events',
    `chats/${direct}/messages`,
    'member-info/members',
    'chats/preferences',
  ])
    expect((await actors[8].agent.get(`/api/${path}`)).status).toBe(401);
});

it('personal notification sound upload is validated, private, persistent and removable', async () => {
  const path = '/api/chats/preferences/sound';
  const put = (rank: number, bytes: Buffer, name = 'notification.wav', contentType = 'audio/wav') => actors[rank].agent.post(path).set('Origin', origin).set('X-CSRF-Token', actors[rank].csrf).attach('file', bytes, { filename: name, contentType });
  expect((await put(1, audio)).status).toBe(201);
  let prefs = (await actors[1].agent.get('/api/chats/preferences')).body;
  expect(prefs).toMatchObject({ notificationSound: 'custom', customSoundName: 'notification.wav' });
  const oldKey = prefs.customSoundVersion;
  expect((await actors[1].agent.get(`${path}/file`)).body).toEqual(audio);
  expect((await actors[3].agent.get(`${path}/file?userId=${actors[1].id}`)).status).toBe(404);
  expect((await request(app).get(`${path}/file`)).status).toBe(401);
  expect((await put(1, Buffer.from('not audio'))).status).toBe(400);
  expect((await put(1, audio, 'program.exe')).status).toBe(400);
  expect((await put(1, Buffer.alloc(1024 * 1024 + 1))).status).toBe(400);
  expect((await put(1, audio, 'replacement.wav')).status).toBe(201);
  prefs = (await actors[1].agent.get('/api/chats/preferences')).body;
  expect(prefs.customSoundVersion).not.toBe(oldKey);
  expect(prefs.customSoundName).toBe('replacement.wav');
  const mp3 = Buffer.alloc(417 * 3);
  for (let offset = 0; offset < mp3.length; offset += 417) Buffer.from([0xff, 0xfb, 0x90, 0x00]).copy(mp3, offset);
  expect((await put(1, mp3, 'notification.mp3', 'audio/mpeg')).status).toBe(201);
  const ogg = Buffer.alloc(80); ogg.write('OggS'); ogg[26] = 1; ogg[27] = 19; ogg.write('OpusHead', 28);
  expect((await put(1, ogg, 'notification.ogg', 'audio/ogg')).status).toBe(201);
  const removed = await actors[1].agent.delete(path).set('Origin', origin).set('X-CSRF-Token', actors[1].csrf);
  expect(removed.status).toBe(200);
  expect((await actors[1].agent.get('/api/chats/preferences')).body).toMatchObject({ notificationSound: 'standard', customSoundVersion: null, customSoundName: null });
  expect((await actors[1].agent.get(`${path}/file`)).status).toBe(404);
  expect((await actors[1].agent.patch('/api/chats/preferences').set('Origin', origin).set('X-CSRF-Token', actors[1].csrf).send({ notificationSound: 'custom' })).status).toBe(400);
});

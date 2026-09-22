import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { Prisma } from '@prisma/client';
import { app } from '../server/src/app.js';
import { db } from '../server/src/database/client.js';
import { seed } from '../server/prisma/seed.js';
import { storage } from '../server/src/services/storage.js';

const admin = request.agent(app);
const reader = request.agent(app);
const origin = 'http://localhost:5173';
let csrf = '';
let readerCsrf = '';
let factionId = '';
let otherId = '';
let png: Buffer;
const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF');
const uploadLogo = (id = factionId, buffer = png, contentType = 'image/png') =>
  admin
    .post(`/api/factions/${id}/logo`)
    .set('Origin', origin)
    .set('X-CSRF-Token', csrf)
    .attach('file', buffer, { filename: 'logo.png', contentType });
const uploadDocument = (buffer = png, contentType = 'image/png') =>
  admin
    .post(`/api/attachments/factions/${factionId}`)
    .set('Origin', origin)
    .set('X-CSRF-Token', csrf)
    .attach('file', buffer, { filename: 'document', contentType });
const documents = () => admin.get(`/api/attachments?entityType=factions&entityId=${factionId}`);
const detail = () => admin.get(`/api/factions/${factionId}`);
const removeLogo = () =>
  admin.delete(`/api/factions/${factionId}/logo`).set('Origin', origin).set('X-CSRF-Token', csrf);
const logoUrl = (id: string, parent = factionId) => `/api/factions/${parent}/logo/${id}/file`;

beforeAll(async () => {
  if (!new URL(process.env.DATABASE_URL!).pathname.endsWith('_test'))
    throw new Error('Unsafe database');
  const tables = Prisma.dmmf.datamodel.models.map((m) => `"${m.dbName ?? m.name}"`).join(', ');
  await db.$executeRawUnsafe(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE`);
  await seed();
  const patron = await db.user.findFirstOrThrow();
  await db.user.update({ where: { id: patron.id }, data: { mustChangePassword: false } });
  await db.user.create({
    data: {
      icName: 'Logo Reader',
      normalizedName: 'logo reader',
      passwordHash: patron.passwordHash,
      rankId: 3,
      mustChangePassword: false,
      permissions: { create: { permissionName: 'factions.view' } },
    },
  });
  for (const [agent, icName] of [
    [admin, process.env.INITIAL_ADMIN_NAME],
    [reader, 'Logo Reader'],
  ] as const) {
    const login = await agent
      .post('/api/auth/login')
      .set('Origin', origin)
      .send({ icName, password: process.env.INITIAL_ADMIN_PASSWORD });
    expect(login.status).toBe(200);
    if (agent === admin) csrf = login.body.csrfToken;
    else readerCsrf = login.body.csrfToken;
  }
  factionId = (await db.faction.create({ data: { name: 'Logo Test Faction' } })).id;
  otherId = (await db.faction.create({ data: { name: 'Logo Only Faction' } })).id;
  png = await sharp({ create: { width: 320, height: 80, channels: 4, background: '#c5b680' } })
    .png()
    .toBuffer();
});
afterAll(async () => {
  await db.$disconnect();
});

describe('Separate faction logos', () => {
  it('never decorates factions with document covers, including factions with existing pictures', async () => {
    expect((await detail()).body._logo).toBeNull();
    expect((await documents()).body).toEqual([]);
    expect((await uploadDocument()).status).toBe(201);
    expect((await uploadDocument(pdf, 'application/pdf')).status).toBe(201);
    const faction = (await detail()).body;
    expect(faction._logo).toBeNull();
    expect(faction._cover).toBeUndefined();
    const list = await admin.get('/api/factions?q=Logo%20Test');
    expect(list.body.items[0]._logo).toBeNull();
    expect(list.body.items[0]._cover).toBeUndefined();
    expect((await documents()).body).toHaveLength(2);
  });

  it('supports logo-only factions without creating an attachment', async () => {
    const uploaded = await uploadLogo(otherId);
    expect(uploaded.status, JSON.stringify(uploaded.body)).toBe(201);
    expect((await admin.get(`/api/factions/${otherId}`)).body._logo).toBe(uploaded.body.id);
    expect(
      (await admin.get(`/api/attachments?entityType=factions&entityId=${otherId}`)).body,
    ).toEqual([]);
    const image = await admin.get(logoUrl(uploaded.body.id, otherId));
    expect(image.status).toBe(200);
    expect(image.headers['content-type']).toContain('image/webp');
    const metadata = await sharp(image.body).metadata();
    expect([metadata.width, metadata.height]).toEqual([320, 80]);
  });

  it('uploads, replaces and removes a logo while preserving every document and logging changes', async () => {
    const initialDocs = (await documents()).body;
    const uploaded = await uploadLogo();
    expect(uploaded.status).toBe(201);
    expect((await detail()).body._logo).toBe(uploaded.body.id);
    expect((await documents()).body).toEqual(initialDocs);
    expect((await admin.get(`/api/attachments/${uploaded.body.id}/file`)).status).toBe(404);
    const extra = await uploadDocument();
    expect(extra.status).toBe(201);
    expect((await detail()).body._logo).toBe(uploaded.body.id);
    const allDocs = (await documents()).body;
    const old = await db.factionLogo.findUniqueOrThrow({ where: { factionId } });
    const replaced = await uploadLogo();
    expect(replaced.status).toBe(201);
    expect(replaced.body.id).not.toBe(uploaded.body.id);
    expect((await detail()).body._logo).toBe(replaced.body.id);
    expect((await admin.get(logoUrl(uploaded.body.id))).status).toBe(404);
    await expect(storage.get(old.filename)).rejects.toThrow();
    expect((await admin.get(logoUrl(replaced.body.id, otherId))).status).toBe(404);
    expect((await removeLogo()).status).toBe(200);
    expect((await removeLogo()).status).toBe(200);
    expect((await detail()).body._logo).toBeNull();
    expect((await detail()).body._cover).toBeUndefined();
    expect((await documents()).body).toEqual(allDocs);
    for (const doc of allDocs)
      expect((await admin.get(`/api/attachments/${doc.id}/file`)).status).toBe(200);
    const events = await db.auditLog.findMany({
      where: { entityId: factionId, action: { startsWith: 'LOGO_' } },
      orderBy: { createdAt: 'asc' },
    });
    expect(events.map((event) => event.action)).toEqual([
      'LOGO_UPLOAD',
      'LOGO_REPLACE',
      'LOGO_DELETE',
    ]);
    expect(events[1].beforeData).toMatchObject({ id: uploaded.body.id });
    expect(events[1].afterData).toMatchObject({ id: replaced.body.id });
    expect(events[2].afterData).toBeNull();
  });

  it('keeps image validation, size limits, authentication, CSRF and faction permissions', async () => {
    for (const [buffer, contentType] of [
      [pdf, 'application/pdf'],
      [pdf, 'image/png'],
      [Buffer.from('not an image'), 'image/png'],
      [Buffer.alloc(10 * 1024 * 1024 + 1), 'image/png'],
    ] as const)
      expect((await uploadLogo(factionId, buffer, contentType)).status).toBe(400);
    expect(
      (await request(app).post(`/api/factions/${factionId}/logo`).set('Origin', origin)).status,
    ).toBe(401);
    expect((await admin.post(`/api/factions/${factionId}/logo`).set('Origin', origin)).status).toBe(
      403,
    );
    expect(
      (
        await reader
          .post(`/api/factions/${factionId}/logo`)
          .set('Origin', origin)
          .set('X-CSRF-Token', readerCsrf)
          .attach('file', png, { filename: 'logo.png', contentType: 'image/png' })
      ).status,
    ).toBe(403);
    expect(
      (
        await reader
          .delete(`/api/factions/${factionId}/logo`)
          .set('Origin', origin)
          .set('X-CSRF-Token', readerCsrf)
      ).status,
    ).toBe(403);
    const logo = await db.factionLogo.findUniqueOrThrow({ where: { factionId: otherId } });
    expect((await reader.get(logoUrl(logo.id, otherId))).status).toBe(200);
    expect((await request(app).get(logoUrl(logo.id, otherId))).status).toBe(401);
    expect(
      (
        await admin
          .patch(`/api/factions/${factionId}`)
          .set('Origin', origin)
          .set('X-CSRF-Token', csrf)
          .send({ logoAttachmentId: logo.id })
      ).status,
    ).toBe(400);
    expect((await detail()).body._logo).toBeNull();
  });

  it('serializes concurrent replacements and removal without leaving multiple logos', async () => {
    const results = await Promise.all([uploadLogo(), uploadLogo()]);
    expect(results.map((result) => result.status)).toEqual([201, 201]);
    expect(await db.factionLogo.count({ where: { factionId } })).toBe(1);
    const current = (await detail()).body._logo;
    expect((await admin.get(logoUrl(current))).status).toBe(200);
    const removed = await Promise.all([removeLogo(), removeLogo()]);
    expect(removed.map((result) => result.status)).toEqual([200, 200]);
    expect((await detail()).body._logo).toBeNull();
  });
});

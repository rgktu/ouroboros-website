import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { Prisma } from '@prisma/client';
import { app } from '../server/src/app.js';
import { db } from '../server/src/database/client.js';
import { seed } from '../server/prisma/seed.js';

const admin = request.agent(app);
const origin = 'http://localhost:5173';
let csrf = '';
let factionId = '';
let png: Buffer;

beforeAll(async () => {
  if (!new URL(process.env.DATABASE_URL!).pathname.endsWith('_test'))
    throw new Error('Unsafe database');
  const tables = Prisma.dmmf.datamodel.models.map((m) => `"${m.dbName ?? m.name}"`).join(', ');
  await db.$executeRawUnsafe(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE`);
  await seed();
  const patron = await db.user.findFirstOrThrow();
  await db.user.update({ where: { id: patron.id }, data: { mustChangePassword: false } });

  const login = await admin
    .post('/api/auth/login')
    .set('Origin', origin)
    .send({ icName: process.env.INITIAL_ADMIN_NAME, password: process.env.INITIAL_ADMIN_PASSWORD });
  expect(login.status).toBe(200);
  csrf = login.body.csrfToken;

  const res = await admin
    .post('/api/factions')
    .set('Origin', origin)
    .set('X-CSRF-Token', csrf)
    .send({
      name: 'Ouroboros Test Faction',
      status: 'AKTIV',
      colors: [
        { name: 'Schwarz', hex: '#000000' },
        { name: 'Gold', hex: '#d0b46c' },
      ],
    });
  expect(res.status).toBe(201);
  factionId = res.body.id;

  png = await sharp({ create: { width: 100, height: 100, channels: 4, background: '#000000' } })
    .png()
    .toBuffer();
});

afterAll(async () => {
  await db.$disconnect();
});

describe('Faction Extensions (Colors, Members, Clothing)', () => {
  it('saves and updates multiple faction colors cleanly', async () => {
    let detail = await admin.get(`/api/factions/${factionId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.colors).toHaveLength(2);
    expect(detail.body.colors[0]).toMatchObject({ name: 'Schwarz', hex: '#000000' });
    expect(detail.body.colors[1]).toMatchObject({ name: 'Gold', hex: '#d0b46c' });

    // Update colors: 3 colors
    const updated = await admin
      .patch(`/api/factions/${factionId}`)
      .set('Origin', origin)
      .set('X-CSRF-Token', csrf)
      .send({
        colors: [
          { name: 'Schwarz', hex: '#000000' },
          { name: 'Rot', hex: '#ff0000' },
          { name: 'Weiß', hex: '#ffffff' },
        ],
      });
    expect(updated.status).toBe(200);

    detail = await admin.get(`/api/factions/${factionId}`);
    expect(detail.body.colors).toHaveLength(3);
    expect(detail.body.colors.map((c: { name: string }) => c.name)).toEqual(['Schwarz', 'Rot', 'Weiß']);
  });

  it('manages faction members (create, edit, delete, list)', async () => {
    // Create member
    const create = await admin
      .post('/api/faction-members')
      .set('Origin', origin)
      .set('X-CSRF-Token', csrf)
      .send({
        factionId,
        firstName: 'Marcus',
        lastName: 'Vane',
        phone: '555-1234',
        rank: 'Leader',
        notes: 'Founder of section',
      });
    expect(create.status).toBe(201);
    expect(create.body.firstName).toBe('Marcus');
    expect(create.body.lastName).toBe('Vane');
    const memberId = create.body.id;

    // List members
    const list = await admin.get(`/api/faction-members?factionId=${factionId}`);
    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0]).toMatchObject({
      firstName: 'Marcus',
      lastName: 'Vane',
      phone: '555-1234',
      rank: 'Leader',
    });

    // Update member
    const edit = await admin
      .patch(`/api/faction-members/${memberId}`)
      .set('Origin', origin)
      .set('X-CSRF-Token', csrf)
      .send({
        rank: 'Co-Leader',
      });
    expect(edit.status).toBe(200);
    expect(edit.body.rank).toBe('Co-Leader');

    // Delete member
    const del = await admin
      .delete(`/api/faction-members/${memberId}`)
      .set('Origin', origin)
      .set('X-CSRF-Token', csrf);
    expect(del.status).toBe(200);

    const afterList = await admin.get(`/api/faction-members?factionId=${factionId}`);
    expect(afterList.body.items).toHaveLength(0);
  });

  it('manages clothing and clothing image attachments', async () => {
    // Create clothing item
    const create = await admin
      .post('/api/faction-clothing')
      .set('Origin', origin)
      .set('X-CSRF-Token', csrf)
      .send({
        factionId,
        name: 'Führungsoutfit',
        description: 'Schwarzer Anzug mit goldener Krawatte',
      });
    expect(create.status).toBe(201);
    const clothingId = create.body.id;

    // Attach image to clothing item
    const attach = await admin
      .post(`/api/attachments/faction-clothing/${clothingId}`)
      .set('Origin', origin)
      .set('X-CSRF-Token', csrf)
      .attach('file', png, { filename: 'outfit.png', contentType: 'image/png' });
    expect(attach.status).toBe(201);

    // List clothing images
    const attachments = await admin.get(
      `/api/attachments?entityType=faction-clothing&entityId=${clothingId}`,
    );
    expect(attachments.status).toBe(200);
    expect(attachments.body).toHaveLength(1);

    // Faction logo must remain null and unaffected by clothing images
    const detail = await admin.get(`/api/factions/${factionId}`);
    expect(detail.body._logo).toBeNull();

    // Delete clothing item
    const del = await admin
      .delete(`/api/faction-clothing/${clothingId}`)
      .set('Origin', origin)
      .set('X-CSRF-Token', csrf);
    expect(del.status).toBe(200);
  });
});

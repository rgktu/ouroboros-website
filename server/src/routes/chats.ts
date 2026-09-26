import { Router } from 'express';
import { z } from 'zod';
import { db } from '../database/client.js';
import { chatChannels, canChat, canUseMessenger } from '../../../shared/chats.js';
import { idSchema } from '../../../shared/validation.js';
import { AppError } from '../utils/errors.js';
import { accessibleChats, authorizeChat, chatMessageInclude } from '../services/chats.js';
import { chatUpload, prepareChatMedia } from '../services/chat-media.js';
import { storage } from '../services/storage.js';
import { mediaNotModified } from '../services/media-cache.js';
import { notificationSoundRouter } from './notification-sound.js';

export const chatsRouter = Router();
chatsRouter.use((req, _res, next) => {
  if (!canUseMessenger(req.user!))
    throw new AppError(403, 'FORBIDDEN', 'Kein Zugriff auf Nachrichten.');
  next();
});
chatsRouter.use('/preferences/sound', notificationSoundRouter);
chatsRouter.get('/', async (req, res) => {
  const keys = chatChannels.filter((c) => canChat(req.user!, c.key)).map((c) => c.key);
  const channels = await db.chatChannel.findMany({ where: { kind: 'GROUP', key: { in: keys } } });
  res.json(keys.map((key) => channels.find((c) => c.key === key)).filter(Boolean));
});
chatsRouter.get('/preferences', async (req, res) => {
  const user = await db.user.findUniqueOrThrow({
    where: { id: req.user!.id },
    select: {
      messageSound: true,
      desktopNotificationsEnabled: true,
      notificationSoundEnabled: true,
      notificationSound: true,
      notificationSoundName: true,
      notificationSoundKey: true,
      notificationSoundVolume: true,
      messageNotificationsEnabled: true,
      sanctionNotificationsEnabled: true,
    },
  });
  res.json({
    messageSound: user.messageSound,
    desktopNotificationsEnabled: user.desktopNotificationsEnabled,
    notificationSoundEnabled: user.notificationSoundEnabled,
    notificationSound: user.notificationSound,
    customSoundName: user.notificationSoundName,
    customSoundVersion: user.notificationSoundKey,
    notificationSoundVolume: user.notificationSoundVolume ?? 80,
    messageNotificationsEnabled: user.messageNotificationsEnabled,
    sanctionNotificationsEnabled: user.sanctionNotificationsEnabled,
  });
});
chatsRouter.patch('/preferences', async (req, res) => {
  const schema = z.object({
    messageSound: z.boolean().optional(),
    desktopNotificationsEnabled: z.boolean().optional(),
    notificationSoundEnabled: z.boolean().optional(),
    notificationSound: z.enum(['standard', 'soft', 'bell', 'minimal', 'digital', 'custom']).optional(),
    notificationSoundVolume: z.coerce.number().int().min(0).max(100).optional(),
    messageNotificationsEnabled: z.boolean().optional(),
    sanctionNotificationsEnabled: z.boolean().optional(),
  }).strict();
  const input = schema.parse(req.body);
  const data: {
    messageSound?: boolean;
    desktopNotificationsEnabled?: boolean;
    notificationSoundEnabled?: boolean;
    notificationSound?: string;
    notificationSoundVolume?: number;
    messageNotificationsEnabled?: boolean;
    sanctionNotificationsEnabled?: boolean;
  } = { ...input };

  // Keep messageSound and notificationSoundEnabled in sync for compatibility
  if (input.notificationSoundEnabled !== undefined && input.messageSound === undefined) {
    data.messageSound = input.notificationSoundEnabled;
  } else if (input.messageSound !== undefined && input.notificationSoundEnabled === undefined) {
    data.notificationSoundEnabled = input.messageSound;
  }

  const updated = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${req.user!.id}::uuid FOR UPDATE`;
    if (input.notificationSound === 'custom') {
      const current = await tx.user.findUniqueOrThrow({ where: { id: req.user!.id }, select: { notificationSoundKey: true } });
      if (!current.notificationSoundKey) throw new AppError(400, 'VALIDATION', 'Bitte zuerst einen eigenen Sound hochladen.');
    }
    return tx.user.update({
    where: { id: req.user!.id },
    data,
    select: {
      messageSound: true,
      desktopNotificationsEnabled: true,
      notificationSoundEnabled: true,
      notificationSound: true,
      notificationSoundName: true,
      notificationSoundKey: true,
      notificationSoundVolume: true,
      messageNotificationsEnabled: true,
      sanctionNotificationsEnabled: true,
    },
    });
  });
  const { notificationSoundName, notificationSoundKey, ...preferences } = updated;
  res.json({ ...preferences, customSoundName: notificationSoundName, customSoundVersion: notificationSoundKey });
});
chatsRouter.get('/inbox', async (req, res) => {
  const user = req.user!;
  const channels = await db.chatChannel.findMany({
    where: accessibleChats(user),
    include: {
      participants: {
        where: { OR: [{ userId: user.id }, { channel: { kind: 'DIRECT' } }] },
        include: {
          user: {
            select: {
              id: true,
              icName: true,
              rankId: true,
              status: true,
              Member_userId: { select: { name: true, rank: true } },
            },
          },
        },
      },
      messages: {
        orderBy: { sequence: 'desc' },
        take: 1,
        select: { content: true, createdAt: true, attachment: { select: { kind: true } } },
      },
    },
  });
  const unread = await db.chatMessage.groupBy({
    by: ['channelId'],
    where: {
      authorId: { not: user.id },
      OR: channels.map((c) => ({
        channelId: c.id,
        sequence: { gt: c.participants.find((p) => p.userId === user.id)?.lastReadSequence ?? 0 },
      })),
    },
    _count: { _all: true },
  });
  const items = channels
    .map((c) => {
      const peer = c.participants.find((p) => p.userId !== user.id)?.user;
      return {
        id: c.id,
        key: c.key,
        kind: c.kind,
        name:
          c.kind === 'DIRECT' ? (peer?.Member_userId?.name ?? peer?.icName ?? 'Mitglied') : c.name,
        description: c.kind === 'DIRECT' ? 'Private Unterhaltung' : c.description,
        rank: c.kind === 'DIRECT' ? (peer?.Member_userId?.rank ?? peer?.rankId ?? null) : null,
        available: c.kind !== 'DIRECT' || peer?.status === 'AKTIV',
        lastMessage: c.messages[0] ?? null,
        unread: unread.find((count) => count.channelId === c.id)?._count._all ?? 0,
      };
    })
    .sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'GROUP' ? -1 : 1;
      if (a.kind === 'GROUP')
        return (
          chatChannels.findIndex((c) => c.key === a.key) -
          chatChannels.findIndex((c) => c.key === b.key)
        );
      return (
        (b.lastMessage?.createdAt.getTime() ?? 0) - (a.lastMessage?.createdAt.getTime() ?? 0) ||
        a.name.localeCompare(b.name)
      );
    });
  res.json({ items, unread: items.reduce((sum, item) => sum + item.unread, 0) });
});
chatsRouter.post('/direct', async (req, res) => {
  const { memberId } = z.object({ memberId: idSchema }).strict().parse(req.body);
  const member = await db.member.findFirst({
    where: { id: memberId, deletedAt: null },
    select: { userId: true, name: true, rank: true, user: { select: { status: true } } },
  });
  if (!member) throw new AppError(404, 'NOT_FOUND', 'Mitglied nicht gefunden.');
  if (!member.userId || !member.user)
    throw new AppError(
      409,
      'UNAVAILABLE',
      'Mit diesem Mitglied ist noch kein Benutzerkonto verknüpft.',
    );
  if (member.user.status !== 'AKTIV')
    throw new AppError(409, 'UNAVAILABLE', 'Das verknüpfte Benutzerkonto ist deaktiviert.');
  if (member.userId === req.user!.id)
    throw new AppError(400, 'SELF_CHAT', 'Du kannst dir nicht selbst schreiben.');
  const userIds = [req.user!.id, member.userId].sort();
  const pairKey = userIds.join(':');
  const channel = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${pairKey}, 0))`;
    return tx.chatChannel.upsert({
      where: { pairKey },
      update: {},
      create: {
        key: `DM:${pairKey}`,
        pairKey,
        kind: 'DIRECT',
        name: 'Direktnachricht',
        description: 'Private Unterhaltung',
        participants: { create: userIds.map((userId) => ({ userId })) },
      },
    });
  });
  res.json({ id: channel.id, channel: {
    id: channel.id, key: channel.key, kind: 'DIRECT', name: member.name,
    description: 'Private Unterhaltung', rank: member.rank, available: true,
    lastMessage: null, unread: 0,
  } });
});
chatsRouter.get('/events', async (req, res) => {
  const { after } = z
    .object({
      path: z.literal('chats/events').optional(),
      after: z.coerce.number().int().min(0).optional(),
    })
    .strict()
    .parse(req.query);
  // Missing cursor establishes a baseline, never replaying historical notifications on reload.
  if (after === undefined) {
    const last = await db.chatMessage.aggregate({
      where: { channel: accessibleChats(req.user!) },
      _max: { sequence: true },
    });
    res.json({ items: [], cursor: last._max.sequence ?? 0, hasMore: false });
    return;
  }
  const rows = await db.chatMessage.findMany({
    where: {
      sequence: { gt: after },
      channel: accessibleChats(req.user!),
    },
    orderBy: { sequence: 'asc' },
    take: 101,
    select: {
      id: true,
      sequence: true,
      channelId: true,
      authorId: true,
      content: true,
      author: { select: { icName: true } },
      channel: {
        select: {
          key: true,
          kind: true,
          name: true,
        },
      },
    },
  });
  const page = rows.slice(0, 100);
  res.json({
    cursor: page.at(-1)?.sequence ?? after,
    hasMore: rows.length > 100,
    items: page
      .filter(
        (m) =>
          m.authorId !== req.user!.id,
      )
      .map((m) => ({
        id: m.id,
        sequence: m.sequence,
        channelId: m.channelId,
        channelKey: m.channel.key,
        kind: m.channel.kind,
        name: m.channel.name,
        authorName: m.author.icName,
        preview: m.content.slice(0, 160),
      })),
  });
});
chatsRouter.use('/:channel/messages', async (req, res, next) => {
  const channel = await authorizeChat(
    req.user!,
    String(req.params.channel),
    db,
    req.method === 'POST',
  );
  res.locals.channelId = channel.id;
  next();
});
chatsRouter.get('/:channel/messages', async (req, res) => {
  const optionalCursor = z.preprocess((v) => (v === '' ? undefined : v), idSchema.optional());
  const { before, after } = z
    .object({
      path: z.literal(`chats/${req.params.channel}/messages`).optional(),
      before: optionalCursor,
      after: optionalCursor,
    })
    .strict()
    .parse(req.query);
  if (before && after)
    throw new AppError(400, 'CURSOR', 'Es kann nur ein Nachrichtenzeiger verwendet werden.');
  const channelId = String(res.locals.channelId);
  const cursor =
    before || after
      ? await db.chatMessage.findFirst({ where: { id: before ?? after, channelId }, select: { sequence: true } })
      : null;
  if ((before || after) && !cursor)
    throw new AppError(400, 'CURSOR', 'Ungültiger Nachrichtenzeiger.');
  const rows = await db.chatMessage.findMany({
    where: {
      channelId,
      ...(cursor ? { sequence: { [after ? 'gt' : 'lt']: cursor.sequence } } : {}),
    },
    orderBy: { sequence: after ? 'asc' : 'desc' },
    take: 51,
    include: chatMessageInclude,
  });
  const items = after ? rows.slice(0, 50) : rows.slice(0, 50).reverse();
  res.json({
    items,
    nextCursor: !after && rows.length > 50 ? items[0].id : null,
    hasMore: rows.length > 50,
  });
});
chatsRouter.post('/:channel/messages', chatUpload, async (req, res) => {
  const { content } = z
    .object({ content: z.string().trim().max(4000).default('') })
    .strict()
    .parse(req.body ?? {});
  if (!content && !req.file)
    throw new AppError(400, 'VALIDATION', 'Bitte eine Nachricht oder einen Anhang auswählen.');
  const prepared = req.file ? await prepareChatMedia(req.file) : null;
  if (prepared) await storage.put(prepared.filename, prepared.buffer);
  try {
    const message = await db.$transaction(async (tx) => {
      // Keep sequence allocation in commit order: concurrent sends cannot skip delivery.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(812813)`;
      await authorizeChat(req.user!, String(res.locals.channelId), tx, true);
      const active = await tx.user.findUnique({
        where: { id: req.user!.id },
        select: { status: true },
      });
      if (active?.status !== 'AKTIV')
        throw new AppError(401, 'UNAUTHORIZED', 'Bitte erneut anmelden.');
      return tx.chatMessage.create({
        data: {
          channelId: String(res.locals.channelId),
          authorId: req.user!.id,
          content,
          ...(prepared
            ? {
                attachment: {
                  create: {
                    filename: prepared.filename,
                    originalName: prepared.originalName,
                    mimeType: prepared.mimeType,
                    kind: prepared.kind,
                    size: prepared.buffer.length,
                  },
                },
              }
            : {}),
        },
        include: chatMessageInclude,
      });
    });
    res.status(201).json(message);
  } catch (error) {
    if (prepared)
      await storage
        .remove(prepared.filename)
        .catch(() => console.error('Chat upload cleanup failed'));
    throw error;
  }
});
chatsRouter.post('/:channel/read', async (req, res) => {
  const channel = await authorizeChat(req.user!, String(req.params.channel));
  const { messageId } = z.object({ messageId: idSchema }).strict().parse(req.body);
  const message = await db.chatMessage.findFirst({
    where: { id: messageId, channelId: channel.id },
    select: { sequence: true },
  });
  if (!message) throw new AppError(400, 'CURSOR', 'Ungültiger Nachrichtenzeiger.');
  await db.$executeRaw`INSERT INTO "ChatParticipant" ("channelId", "userId", "lastReadSequence")
    VALUES (${channel.id}::uuid, ${req.user!.id}::uuid, ${message.sequence})
    ON CONFLICT ("channelId", "userId") DO UPDATE SET "lastReadSequence" = GREATEST("ChatParticipant"."lastReadSequence", EXCLUDED."lastReadSequence")`;
  res.json({ ok: true });
});
chatsRouter.get('/attachments/:id/file', async (req, res) => {
  const attachment = await db.chatAttachment.findUnique({
    where: { id: idSchema.parse(req.params.id) },
    include: { message: { select: { channelId: true } } },
  });
  if (!attachment) throw new AppError(404, 'NOT_FOUND', 'Datei nicht gefunden.');
  await authorizeChat(req.user!, attachment.message.channelId);
  if (mediaNotModified(req, res, attachment.id)) return;
  const file = await storage.get(attachment.filename);
  res.setHeader('Content-Type', attachment.mimeType);
  res.setHeader(
    'Content-Disposition',
    `inline; filename*=UTF-8''${encodeURIComponent(attachment.originalName)}`,
  );
  res.setHeader('Accept-Ranges', 'bytes');
  const range = req.get('Range');
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    const start = match?.[1] ? Number(match[1]) : Math.max(0, file.length - Number(match?.[2]));
    const end =
      match?.[1] && match[2] ? Math.min(Number(match[2]), file.length - 1) : file.length - 1;
    if (
      !match ||
      (!match[1] && !match[2]) ||
      !Number.isSafeInteger(start) ||
      start > end ||
      start >= file.length
    ) {
      res.setHeader('Content-Range', `bytes */${file.length}`);
      res.status(416).end();
      return;
    }
    res.setHeader('Content-Range', `bytes ${start}-${end}/${file.length}`);
    res.status(206).send(file.subarray(start, end + 1));
    return;
  }
  res.send(file);
});

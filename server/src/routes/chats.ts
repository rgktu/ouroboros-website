import { Router } from 'express';
import { z } from 'zod';
import { db } from '../database/client.js';
import { canChat, chatChannels } from '../../../shared/chats.js';
import { AppError } from '../utils/errors.js';

export const chatsRouter = Router();
chatsRouter.get('/', async (req, res) => {
  const keys = chatChannels.filter((c) => canChat(req.user!, c.key)).map((c) => c.key);
  const channels = await db.chatChannel.findMany({ where: { key: { in: keys } } });
  res.json(keys.map((key) => channels.find((c) => c.key === key)).filter(Boolean));
});
chatsRouter.use('/:channel/messages', async (req, res, next) => {
  const key = z.string().max(50).parse(req.params.channel).toUpperCase();
  // Authorize before loading messages, for both stable keys and known channel IDs.
  const channel = await db.chatChannel.findFirst({
    where: {
      OR: [
        { key },
        ...(z.string().uuid().safeParse(req.params.channel).success
          ? [{ id: String(req.params.channel) }]
          : []),
      ],
    },
  });
  if (!channel) throw new AppError(404, 'NOT_FOUND', 'Chat nicht gefunden.');
  if (!canChat(req.user!, channel.key))
    throw new AppError(403, 'FORBIDDEN', 'Kein Zugriff auf diesen Chat.');
  res.locals.channelId = channel.id;
  next();
});
const author = {
  select: { id: true, icName: true, rankId: true, rank: { select: { name: true } } },
} as const;
chatsRouter.get('/:channel/messages', async (req, res) => {
  const before =
  typeof req.query.before === 'string' &&
  z.string().uuid().safeParse(req.query.before).success
    ? req.query.before
    : undefined;

const after =
  typeof req.query.after === 'string' &&
  z.string().uuid().safeParse(req.query.after).success
    ? req.query.after
    : undefined;

if (before && after) {
  throw new AppError(
    400,
    'CURSOR',
    'Es kann nur ein Nachrichtenzeiger verwendet werden.',
  );
}
  const channelId = String(res.locals.channelId);
  const cursor =
    before || after
      ? await db.chatMessage.findFirst({ where: { id: before ?? after, channelId } })
      : null;
  if ((before || after) && !cursor)
    throw new AppError(400, 'CURSOR', 'Ungültiger Nachrichtenzeiger.');
  const rows = await db.chatMessage.findMany({
    where: {
      channelId,
      ...(cursor
        ? {
            OR: [
              { createdAt: { [after ? 'gt' : 'lt']: cursor.createdAt } },
              { createdAt: cursor.createdAt, id: { [after ? 'gt' : 'lt']: cursor.id } },
            ],
          }
        : {}),
    },
    orderBy: [{ createdAt: after ? 'asc' : 'desc' }, { id: after ? 'asc' : 'desc' }],
    take: 51,
    include: { author },
  });
  const items = after ? rows.slice(0, 50) : rows.slice(0, 50).reverse();
  res.json({
    items,
    nextCursor: !after && rows.length > 50 ? items[0].id : null,
    hasMore: rows.length > 50,
  });
});
chatsRouter.post('/:channel/messages', async (req, res) => {
  const { content } = z
    .object({ content: z.string().trim().min(1, 'Bitte eine Nachricht eingeben.').max(4000) })
    .strict()
    .parse(req.body);
  const message = await db.chatMessage.create({
    data: { channelId: String(res.locals.channelId), authorId: req.user!.id, content },
    include: { author },
  });
  // Ordinary messages deliberately do not enter the global audit log.
  res.status(201).json(message);
});

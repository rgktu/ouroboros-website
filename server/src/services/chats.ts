import type { Prisma } from '@prisma/client';
import { db } from '../database/client.js';
import { canChat, canUseMessenger, chatChannels } from '../../../shared/chats.js';
import type { SessionUser } from '../../../shared/permissions.js';
import { AppError } from '../utils/errors.js';
import { idSchema } from '../../../shared/validation.js';

export const chatAuthor = {
  select: { id: true, icName: true, rankId: true, rank: { select: { name: true } } },
} as const;
export const chatAttachment = {
  select: { id: true, originalName: true, mimeType: true, kind: true, size: true, createdAt: true },
} as const;
export const chatMessageInclude = { author: chatAuthor, attachment: chatAttachment } as const;
export function accessibleChats(user: SessionUser): Prisma.ChatChannelWhereInput {
  if (!canUseMessenger(user)) return { id: { in: [] } };
  return {
    OR: [
      {
        kind: 'GROUP',
        key: { in: chatChannels.filter((c) => canChat(user, c.key)).map((c) => c.key) },
      },
      { kind: 'DIRECT', participants: { some: { userId: user.id } } },
    ],
  };
}
export async function authorizeChat(
  user: SessionUser,
  key: string,
  tx: Prisma.TransactionClient = db,
  write = false,
) {
  const channel = await tx.chatChannel.findFirst({
    where: {
      OR: [{ key: key.toUpperCase() }, ...(idSchema.safeParse(key).success ? [{ id: key }] : [])],
    },
    include: { participants: { where: { channel: { kind: 'DIRECT' } }, include: { user: { select: { id: true, status: true } } } } },
  });
  if (!channel) throw new AppError(404, 'NOT_FOUND', 'Chat nicht gefunden.');
  const allowed =
    canUseMessenger(user) &&
    (channel.kind === 'DIRECT'
      ? channel.participants.some((p) => p.userId === user.id)
      : canChat(user, channel.key));
  if (!allowed) throw new AppError(403, 'FORBIDDEN', 'Kein Zugriff auf diesen Chat.');
  if (
    write &&
    channel.kind === 'DIRECT' &&
    channel.participants.some((p) => p.user.status !== 'AKTIV')
  )
    throw new AppError(409, 'UNAVAILABLE', 'Dieser Zugang ist nicht mehr aktiv.');
  return channel;
}

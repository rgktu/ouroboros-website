import { Router } from 'express';
import { z } from 'zod';
import { db } from '../database/client.js';
import { resourceMap } from '../../../shared/resources.js';
import { idSchema } from '../../../shared/validation.js';
import { demand } from '../permissions/access.js';
import { AppError } from '../utils/errors.js';
import { findRecord } from '../services/records.js';
import { storage } from '../services/storage.js';
import { audit } from '../services/audit.js';
import { mediaNotModified } from '../services/media-cache.js';
import { upload, prepareUpload } from '../services/upload.js';

export const attachmentsRouter = Router();
const parentSchema = z.object({ entityType: z.string().max(60), entityId: idSchema }).strict();
attachmentsRouter.get('/', async (req, res) => {
  const { entityType, entityId } = parentSchema
    // Accept only this endpoint's Vercel rewrite metadata, never use it as a DB filter.
    .extend({ path: z.literal('attachments').optional() })
    .strict()
    .parse(req.query);
  const query = { entityType, entityId };
  const resource = resourceMap[query.entityType];
  if (!resource?.images) throw new AppError(404, 'NOT_FOUND', 'Akte nicht gefunden.');
  demand(req.user!, `${resource.key}.view`);
  await findRecord(resource, query.entityId);
  res.json(
    await db.attachment.findMany({
      where: { ...query, deletedAt: null },
      select: { id: true, originalName: true, mimeType: true, size: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    }),
  );
});
attachmentsRouter.post(
  '/:entityType/:entityId',
  async (req, _res, next) => {
    const { entityType, entityId } = parentSchema.parse(req.params);
    const resource = resourceMap[entityType];
    if (!resource?.images) throw new AppError(404, 'NOT_FOUND', 'Akte nicht gefunden.');
    demand(req.user!, `${entityType}.manage`);
    await findRecord(resource, entityId);
    next();
  },
  upload.single('file'),
  async (req, res) => {
    const { entityType, entityId } = parentSchema.parse(req.params);
    const { buffer, mimeType, filename, originalName } = await prepareUpload(req.file);
    await storage.put(filename, buffer);
    try {
      const record = await db.$transaction(async (tx) => {
        await findRecord(resourceMap[entityType], entityId, tx);
        const attachment = await tx.attachment.create({
          data: {
            entityType,
            entityId,
            filename,
            originalName,
            mimeType,
            size: buffer.length,
            uploadedBy: req.user!.id,
          },
        });
        await audit(tx, req.user!, {
          action: 'IMAGE_UPLOAD',
          area: entityType,
          entityType,
          entityId,
          description: `Datei „${attachment.originalName}“ hinzugefügt.`,
          after: { id: attachment.id, originalName: attachment.originalName },
        });
        return {
          id: attachment.id,
          originalName: attachment.originalName,
          mimeType,
          size: attachment.size,
        };
      });
      res.status(201).json(record);
    } catch (error) {
      await storage.remove(filename);
      throw error;
    }
  },
);
attachmentsRouter.get('/:id/file', async (req, res) => {
  const attachment = await db.attachment.findFirst({
    where: { id: idSchema.parse(req.params.id), deletedAt: null },
  });
  if (!attachment || !resourceMap[attachment.entityType]?.images) throw new AppError(404, 'NOT_FOUND', 'Datei nicht gefunden.');
  demand(req.user!, `${attachment.entityType}.view`);
  await findRecord(resourceMap[attachment.entityType], attachment.entityId);
  if (mediaNotModified(req, res, attachment.id)) return;
  const file = await storage.get(attachment.filename);
  res.setHeader('Content-Type', attachment.mimeType);
  res.setHeader(
    'Content-Disposition',
    `${attachment.mimeType === 'application/pdf' ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(attachment.originalName)}`,
  );
  res.send(file);
});
attachmentsRouter.delete('/:id', async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const attachment = await db.attachment.findFirst({ where: { id, deletedAt: null } });
  if (!attachment || !resourceMap[attachment.entityType]?.images) throw new AppError(404, 'NOT_FOUND', 'Datei nicht gefunden.');
  demand(req.user!, `${attachment.entityType}.manage`);
  await findRecord(resourceMap[attachment.entityType], attachment.entityId);
  await db.$transaction(async (tx) => {
    await tx.attachment.update({ where: { id }, data: { deletedAt: new Date() } });
    await audit(tx, req.user!, {
      action: 'IMAGE_DELETE',
      area: attachment.entityType,
      entityType: attachment.entityType,
      entityId: attachment.entityId,
      description: `Datei „${attachment.originalName}“ entfernt.`,
    });
  });
  await storage.remove(attachment.filename);
  res.json({ ok: true });
});

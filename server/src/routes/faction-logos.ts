import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { db } from '../database/client.js';
import { resourceMap } from '../../../shared/resources.js';
import { idSchema } from '../../../shared/validation.js';
import { requirePermission } from '../permissions/access.js';
import { findRecord } from '../services/records.js';
import { upload, prepareUpload } from '../services/upload.js';
import { storage } from '../services/storage.js';
import { audit } from '../services/audit.js';
import { AppError } from '../utils/errors.js';

export const factionLogosRouter = Router({ mergeParams: true });
factionLogosRouter.use(requirePermission('factions.view'), async (req, _res, next) => {
  await findRecord(resourceMap.factions, idSchema.parse(req.params.id));
  next();
});

// Cleanup must not report a committed logo change as failed. Only logo-owned files reach here.
async function removeLogoFile(filename: string) {
  await storage.remove(filename).catch(() => console.error('Faction logo file cleanup failed'));
}

factionLogosRouter.post(
  '/',
  requirePermission('factions.manage'),
  upload.single('file'),
  async (req, res) => {
    const factionId = idSchema.parse(req.params.id);
    const { buffer, ...file } = await prepareUpload(req.file, true);
    await storage.put(file.filename, buffer);
    let result;
    try {
      result = await db.$transaction(async (tx) => {
        // Serialize replacement/removal for this faction, including an initially missing logo.
        await tx.$queryRaw`SELECT id FROM "Faction" WHERE id = ${factionId}::uuid FOR UPDATE`;
        const faction = await findRecord(resourceMap.factions, factionId, tx);
        const before = await tx.factionLogo.findUnique({ where: { factionId } });
        const data = {
          ...file,
          id: randomUUID(),
          size: buffer.length,
          uploadedBy: req.user!.id,
          createdAt: new Date(),
        };
        const logo = await tx.factionLogo.upsert({
          where: { factionId },
          create: { ...data, factionId },
          update: data,
        });
        await tx.faction.update({ where: { id: factionId }, data: { updatedAt: new Date() } });
        await audit(tx, req.user!, {
          action: before ? 'LOGO_REPLACE' : 'LOGO_UPLOAD',
          area: 'factions',
          entityType: 'factions',
          entityId: factionId,
          description: `Fraktionslogo von „${faction.name}“ ${before ? 'ersetzt' : 'hinzugefügt'}.`,
          before: before ? { id: before.id, originalName: before.originalName } : null,
          after: { id: logo.id, originalName: logo.originalName },
        });
        return { id: logo.id, previousFilename: before?.filename };
      });
    } catch (error) {
      await removeLogoFile(file.filename);
      throw error;
    }
    if (result.previousFilename) await removeLogoFile(result.previousFilename);
    res.status(201).json({ id: result.id });
  },
);

factionLogosRouter.delete('/', requirePermission('factions.manage'), async (req, res) => {
  const factionId = idSchema.parse(req.params.id);
  const filename = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Faction" WHERE id = ${factionId}::uuid FOR UPDATE`;
    const faction = await findRecord(resourceMap.factions, factionId, tx);
    const before = await tx.factionLogo.findUnique({ where: { factionId } });
    if (!before) return null;
    await tx.factionLogo.delete({ where: { factionId } });
    await tx.faction.update({ where: { id: factionId }, data: { updatedAt: new Date() } });
    await audit(tx, req.user!, {
      action: 'LOGO_DELETE',
      area: 'factions',
      entityType: 'factions',
      entityId: factionId,
      description: `Fraktionslogo von „${faction.name}“ entfernt.`,
      before: { id: before.id, originalName: before.originalName },
      after: null,
    });
    return before.filename;
  });
  if (filename) await removeLogoFile(filename);
  res.json({ ok: true });
});

factionLogosRouter.get<{ id: string; logoId: string }>('/:logoId/file', async (req, res) => {
  const logo = await db.factionLogo.findFirst({
    where: {
      id: idSchema.parse(req.params.logoId),
      factionId: idSchema.parse(req.params.id),
    },
  });
  if (!logo) throw new AppError(404, 'NOT_FOUND', 'Fraktionslogo nicht gefunden.');
  const file = await storage.get(logo.filename);
  res.setHeader('Content-Type', logo.mimeType);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader(
    'Content-Disposition',
    `inline; filename*=UTF-8''${encodeURIComponent(logo.originalName)}`,
  );
  res.send(file);
});

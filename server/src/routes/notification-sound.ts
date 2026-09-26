import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import { extname } from 'node:path';
import { db } from '../database/client.js';
import { storage } from '../services/storage.js';
import { prepareChatMedia } from '../services/chat-media.js';
import { mediaNotModified } from '../services/media-cache.js';
import { AppError } from '../utils/errors.js';

export const notificationSoundRouter = Router();
const parser = multer({ storage: multer.memoryStorage(), limits: { fileSize: 1024 * 1024, files: 1, fields: 0 } }).single('file');
const upload: RequestHandler = (req, res, next) => parser(req, res, (error) => next(error instanceof multer.MulterError ? new AppError(400, 'UPLOAD', 'Bitte eine MP3-, WAV- oder OGG-Datei bis 1 MB auswählen.') : error));

notificationSoundRouter.post('/', upload, async (req, res) => {
  const file = req.file;
  const allowed: Record<string, string[]> = { '.mp3': ['audio/mpeg'], '.wav': ['audio/wav', 'audio/x-wav', 'audio/wave'], '.ogg': ['audio/ogg', 'application/ogg'] };
  const declared = file?.mimetype.toLowerCase().split(';')[0].trim() ?? '';
  if (!file || !allowed[extname(file.originalname).toLowerCase()]?.includes(declared)) throw new AppError(400, 'FILE_TYPE', 'Nur MP3, WAV oder OGG sind erlaubt.');
  const media = await prepareChatMedia({ ...file, mimetype: declared === 'application/ogg' ? 'audio/ogg' : declared === 'audio/wave' ? 'audio/wav' : declared });
  await storage.put(media.filename, media.buffer);
  let old: string | null;
  try {
    old = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${req.user!.id}::uuid FOR UPDATE`;
      const user = await tx.user.findUniqueOrThrow({ where: { id: req.user!.id }, select: { notificationSoundKey: true } });
      await tx.user.update({ where: { id: req.user!.id }, data: { notificationSoundKey: media.filename, notificationSoundName: media.originalName, notificationSoundMime: media.mimeType, notificationSound: 'custom' } });
      return user.notificationSoundKey;
    });
  } catch (error) { await storage.remove(media.filename); throw error; }
  if (old) await storage.remove(old);
  res.status(201).json({ ok: true });
});
notificationSoundRouter.get('/file', async (req, res) => {
  const user = await db.user.findUniqueOrThrow({ where: { id: req.user!.id }, select: { notificationSoundKey: true, notificationSoundMime: true } });
  if (!user.notificationSoundKey || !user.notificationSoundMime) throw new AppError(404, 'NOT_FOUND', 'Kein eigener Sound hinterlegt.');
  if (mediaNotModified(req, res, user.notificationSoundKey)) return;
  res.type(user.notificationSoundMime).send(await storage.get(user.notificationSoundKey));
});
notificationSoundRouter.delete('/', async (req, res) => {
  const old = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${req.user!.id}::uuid FOR UPDATE`;
    const user = await tx.user.findUniqueOrThrow({ where: { id: req.user!.id }, select: { notificationSoundKey: true } });
    await tx.user.update({ where: { id: req.user!.id }, data: { notificationSoundKey: null, notificationSoundName: null, notificationSoundMime: null, notificationSound: 'standard' } });
    return user.notificationSoundKey;
  });
  if (old) await storage.remove(old);
  res.json({ ok: true });
});

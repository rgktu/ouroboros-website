import multer from 'multer';
import { randomUUID } from 'node:crypto';
import { fileTypeFromBuffer } from 'file-type';
import sharp from 'sharp';
import { AppError } from '../utils/errors.js';

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 0 },
});

export async function prepareUpload(file: Express.Multer.File | undefined, imagesOnly = false) {
  if (!file) throw new AppError(400, 'UPLOAD', 'Bitte eine Datei auswählen.');
  const type = await fileTypeFromBuffer(file.buffer);
  const allowed = ['image/jpeg', 'image/png', 'image/webp'];
  if (!imagesOnly) allowed.push('application/pdf');
  if (!type || !allowed.includes(type.mime) || type.mime !== file.mimetype)
    throw new AppError(
      400,
      'FILE_TYPE',
      imagesOnly
        ? 'Erlaubt sind JPEG, PNG und WEBP mit passendem Dateiinhalt.'
        : 'Erlaubt sind JPEG, PNG, WEBP und PDF mit passendem Dateiinhalt.',
    );
  let buffer = file.buffer;
  let mimeType = type.mime;
  let ext = type.ext;
  if (type.mime.startsWith('image/')) {
    try {
      buffer = await sharp(buffer, { limitInputPixels: 40000000 })
        .rotate()
        .webp({ quality: 90 })
        .toBuffer();
    } catch {
      throw new AppError(400, 'IMAGE', 'Dieses Bild ist beschädigt oder zu groß.');
    }
    mimeType = 'image/webp';
    ext = 'webp';
  }
  const originalName =
    [...file.originalname]
      .filter((c) => c.charCodeAt(0) >= 32 && c !== '/' && c !== '\\')
      .join('')
      .slice(0, 200) || 'Datei';
  return { buffer, mimeType, filename: `${randomUUID()}.${ext}`, originalName };
}

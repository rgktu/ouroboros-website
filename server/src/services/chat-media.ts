import multer from 'multer';
import { randomUUID } from 'node:crypto';
import { fileTypeFromBuffer } from 'file-type';
import { prepareUpload } from './upload.js';
import { AppError } from '../utils/errors.js';
import { chatAudioTypes, chatImageTypes, chatMediaLimit } from '../../../shared/chat-media.js';

const parser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: chatMediaLimit, files: 1, fields: 1, fieldSize: 16000 },
}).single('file');
export const chatUpload: import('express').RequestHandler = (req, res, next) =>
  parser(req, res, (error) => {
    if (error instanceof multer.MulterError)
      return next(
        new AppError(
          400,
          'UPLOAD',
          'Eine Datei mit höchstens 4 MB und optionalem Nachrichtentext ist erlaubt.',
        ),
      );
    next(error);
  });

export async function prepareChatMedia(file: Express.Multer.File) {
  const declared = file.mimetype.toLowerCase().split(';')[0].trim();
  if (chatImageTypes.includes(declared)) {
    const image = await prepareUpload({ ...file, mimetype: declared }, true).catch((error: unknown) => {
      if (error instanceof AppError) throw error;
      throw new AppError(400, 'FILE_TYPE', 'Diese Bilddatei ist beschädigt oder unvollständig.');
    });
    if (image.buffer.length > chatMediaLimit)
      throw new AppError(400, 'UPLOAD', 'Das verarbeitete Bild ist größer als 4 MB.');
    return { ...image, kind: 'IMAGE' as const };
  }
  const type = await fileTypeFromBuffer(file.buffer).catch(() => undefined);
  // WebM shares a container signature with video: require its actual Opus audio header.
  const matches =
    type &&
    ((declared === 'audio/webm' &&
      type.mime === 'video/webm' &&
      file.buffer.includes(Buffer.from('OpusHead'))) ||
      (declared === 'audio/mp4' &&
        ['audio/mp4', 'video/mp4', 'audio/x-m4a'].includes(type.mime) &&
        file.buffer.includes(Buffer.from('soun')) &&
        !file.buffer.includes(Buffer.from('vide'))) ||
      (['audio/wav', 'audio/x-wav'].includes(declared) && type.mime === 'audio/wav') ||
      (declared === 'audio/ogg' && ['audio/ogg', 'audio/opus'].includes(type.mime.split(';')[0].trim())) ||
      (declared === type.mime && ['audio/mpeg', 'audio/flac'].includes(declared)));
  if (!chatAudioTypes.includes(declared) || !matches)
    throw new AppError(
      400,
      'FILE_TYPE',
      'Bitte ein gültiges Bild oder eine Audiodatei (WebM/Opus, Ogg, MP3, WAV, M4A oder FLAC) auswählen.',
    );
  return {
    buffer: file.buffer,
    filename: `${randomUUID()}.${type!.ext}`,
    kind: 'AUDIO' as const,
    mimeType: declared === 'audio/x-wav' ? 'audio/wav' : declared,
    originalName:
      [...file.originalname]
        .filter((c) => c.charCodeAt(0) >= 32 && c !== '/' && c !== '\\')
        .join('')
        .slice(0, 200) || 'Audio',
  };
}

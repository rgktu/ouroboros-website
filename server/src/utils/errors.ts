import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { Prisma } from '@prisma/client';
import multer from 'multer';

export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export const errorHandler: ErrorRequestHandler = (err: unknown, _req, res, _next) => {
  if (err instanceof AppError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message } });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION',
        message: 'Bitte die Eingaben prüfen.',
        fields: err.flatten().fieldErrors,
      },
    });
    return;
  }
  if (err instanceof multer.MulterError) {
    res.status(400).json({
      error: { code: 'UPLOAD', message: 'Datei nicht zulässig. Höchstens 10 MB pro Datei.' },
    });
    return;
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    const conflict = err.code === 'P2002';
    const missing = ['P2003', 'P2025'].includes(err.code);
    if (conflict || missing) {
      res.status(conflict ? 409 : 400).json({
        error: {
          code: conflict ? 'CONFLICT' : 'REFERENCE',
          message: conflict
            ? 'Dieser Eintrag besteht bereits.'
            : 'Ein zugeordneter Eintrag ist nicht verfügbar.',
        },
      });
      return;
    }
  }
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({ error: { code: 'VALIDATION', message: 'Ungültige Eingabe.' } });
    return;
  }
  console.error('Request failed', err instanceof Error ? err.name : 'Unknown error');
  res.status(500).json({
    error: { code: 'INTERNAL', message: 'Der Vorgang konnte nicht abgeschlossen werden.' },
  });
};

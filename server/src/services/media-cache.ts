import type { Request, Response } from 'express';

// Call only AFTER current session, permission and parent checks. Files are immutable by ID.
// Revalidation saves storage downloads without allowing stale access after rights change.
export function mediaNotModified(req: Request, res: Response, id: string) {
  const etag = `"media-${id}"`;
  res.setHeader('Cache-Control', 'private, no-cache');
  res.setHeader('ETag', etag);
  res.vary('Cookie');
  if (!req.get('Range') && req.get('If-None-Match') === etag) {
    res.status(304).end();
    return true;
  }
  return false;
}

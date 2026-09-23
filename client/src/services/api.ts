import { clearQueryCache, invalidateMutation } from './query-cache';
let csrf = '';
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string,
    public fields: Record<string, string[]> = {},
  ) {
    super(message);
  }
}
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData))
    headers.set('Content-Type', 'application/json');
  if (options.method && options.method !== 'GET') headers.set('X-CSRF-Token', csrf);
  let response: Response;
  try {
    response = await fetch(`/api${path}`, { ...options, headers, credentials: 'include' });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError('Die Verbindung ist unterbrochen. Bitte erneut versuchen.', 0, 'NETWORK');
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && path !== '/auth/login') {
      clearQueryCache();
      window.dispatchEvent(new Event('session-expired'));
    }
    throw new ApiError(
      body.error?.message ?? 'Der Vorgang konnte nicht abgeschlossen werden.',
      response.status,
      body.error?.code ?? 'UNKNOWN',
      body.error?.fields,
    );
  }
  if (body.csrfToken) csrf = body.csrfToken;
  if (options.method && !['GET', 'HEAD'].includes(options.method)) invalidateMutation(path);
  return body as T;
}
export const post = <T>(path: string, body: unknown = {}) =>
  api<T>(path, { method: 'POST', body: JSON.stringify(body) });
export const patch = <T>(path: string, body: unknown) =>
  api<T>(path, { method: 'PATCH', body: JSON.stringify(body) });
export function queryString(values: Record<string, unknown>) {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(values))
    if (value !== '' && value !== null && value !== undefined) q.set(key, String(value));
  return q.toString();
}

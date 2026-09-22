import { db } from '../server/src/database/client.js';
import { initialPassword } from '../server/src/auth/password.js';
import { seed } from '../server/prisma/seed.js';
import { env } from '../server/src/config/env.js';
import { once } from 'node:events';
try {
  if (await db.user.count())
    throw new Error('A user already exists. Bootstrap will not replace accounts.');
  const password = initialPassword();
  process.env.INITIAL_ADMIN_NAME = 'Jordann Blackwood';
  process.env.INITIAL_ADMIN_PASSWORD = password;
  await seed();
  delete process.env.INITIAL_ADMIN_PASSWORD;
  const { app } = await import('../server/src/app.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    if (!address || typeof address === 'string')
      throw new Error('Local verification server unavailable');
    const base = `http://127.0.0.1:${address.port}/api`;
    const login = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { Origin: env.CLIENT_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({ icName: 'Jordann Blackwood', password }),
    });
    if (!login.ok) throw new Error('Bootstrap login verification failed');
    const result = (await login.json()) as { csrfToken: string };
    const cookie = login.headers.get('set-cookie')?.split(';')[0];
    if (!cookie) throw new Error('Session cookie missing');
    const me = await fetch(`${base}/auth/me`, { headers: { Cookie: cookie } });
    const profile = (await me.json()) as {
      user: { rank: number; mustChangePassword: boolean; icName: string };
    };
    if (
      profile.user.rank !== 12 ||
      !profile.user.mustChangePassword ||
      profile.user.icName !== 'Jordann Blackwood'
    )
      throw new Error('Unexpected bootstrap profile');
    const logout = await fetch(`${base}/auth/logout`, {
      method: 'POST',
      headers: { Origin: env.CLIENT_URL, Cookie: cookie, 'X-CSRF-Token': result.csrfToken },
    });
    if (!logout.ok) throw new Error('Bootstrap logout verification failed');
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
  console.log('First account created: Jordann Blackwood (rank 12).');
  console.log(`One-time initial password: ${password}`);
  console.log('Only the password hash was stored. A personal password is required at first login.');
} finally {
  await db.$disconnect();
}

import dotenv from 'dotenv';
import { spawnSync } from 'node:child_process';
dotenv.config({ quiet: true });
const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith('_test'))
  throw new Error('TEST_DATABASE_URL must name a separate database ending in _test.');
const result = spawnSync(
  process.execPath,
  [
    'node_modules/prisma/build/index.js',
    'migrate',
    'deploy',
    '--schema',
    'server/prisma/schema.prisma',
  ],
  { stdio: 'inherit', env: { ...process.env, DATABASE_URL: url } },
);
process.exitCode = result.status ?? 1;

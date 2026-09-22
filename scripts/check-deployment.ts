import '../server/src/config/load-env.js';
import { parseEnvironment } from '../server/src/config/env-schema.js';

try {
  parseEnvironment({ ...process.env, NODE_ENV: 'production' });
  console.log('Production environment validated. No secret values logged.');
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Invalid deployment configuration');
  process.exitCode = 1;
}

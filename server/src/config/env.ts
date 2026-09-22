import { resolve } from 'node:path';
import { projectRoot } from './load-env.js';
import { parseEnvironment } from './env-schema.js';

export { projectRoot };
export const env = parseEnvironment(process.env);
export const uploadDirectory = resolve(projectRoot, env.UPLOAD_DIR);

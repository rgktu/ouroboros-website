import dotenv from 'dotenv';
import { resolve, basename } from 'node:path';

export const projectRoot =
  basename(process.cwd()) === 'server' ? resolve(process.cwd(), '..') : process.cwd();
dotenv.config({ path: resolve(projectRoot, '.env'), quiet: true });

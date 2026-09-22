import { mkdir, writeFile, unlink, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { uploadDirectory } from '../config/env.js';
export interface FileStorage {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
}
export const storage: FileStorage = {
  async put(key, data) {
    await mkdir(uploadDirectory, { recursive: true });
    await writeFile(join(uploadDirectory, key), data, { flag: 'wx' });
  },
  get: (key) => readFile(join(uploadDirectory, key)),
  async remove(key) {
    await unlink(join(uploadDirectory, key)).catch((err: NodeJS.ErrnoException) => {
      if (err.code !== 'ENOENT') throw err;
    });
  },
};

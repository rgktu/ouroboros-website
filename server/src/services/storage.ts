import { mkdir, writeFile, unlink, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { uploadDirectory } from '../config/env.js';
import { env } from '../config/env.js';
import { createClient } from '@supabase/supabase-js';
export interface FileStorage {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
}
const bucket = 'private-uploads';
const supabase =
  env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
    ? createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: { autoRefreshToken: false, persistSession: false },
      })
    : null;
export const storage: FileStorage = {
  async put(key, data) {
    if (supabase) {
      const result = await supabase.storage.from(bucket).upload(key, data, { upsert: false });
      if (result.error) throw result.error;
      return;
    }
    await mkdir(uploadDirectory, { recursive: true });
    await writeFile(join(uploadDirectory, key), data, { flag: 'wx' });
  },
  async get(key) {
    if (supabase) {
      const result = await supabase.storage.from(bucket).download(key);
      if (result.error) throw result.error;
      return Buffer.from(await result.data.arrayBuffer());
    }
    return readFile(join(uploadDirectory, key));
  },
  async remove(key) {
    if (supabase) {
      const result = await supabase.storage.from(bucket).remove([key]);
      if (result.error) throw result.error;
      return;
    }
    await unlink(join(uploadDirectory, key)).catch((err: NodeJS.ErrnoException) => {
      if (err.code !== 'ENOENT') throw err;
    });
  },
};

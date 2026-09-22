import { hash, verify, Algorithm } from '@node-rs/argon2';
import { randomBytes } from 'node:crypto';
export const hashPassword = (password: string) =>
  hash(password, { algorithm: Algorithm.Argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
export const verifyPassword = (stored: string, password: string) => verify(stored, password);
export const initialPassword = () => randomBytes(18).toString('base64url');
export const normalizeName = (name: string) =>
  name.normalize('NFKC').trim().toLocaleLowerCase('de-DE');
export const dummyHash = hashPassword(randomBytes(32).toString('hex'));

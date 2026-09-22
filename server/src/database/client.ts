import '../config/load-env.js';
import { PrismaClient } from '@prisma/client';
import { databaseClientUrl } from './connection.js';

const datasourceUrl = databaseClientUrl(process.env.DATABASE_URL);
export const db = new PrismaClient(datasourceUrl ? { datasourceUrl } : undefined);

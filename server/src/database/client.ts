import '../config/load-env.js';
import { PrismaClient } from '@prisma/client';
import { databaseClientUrl } from './connection.js';

const datasourceUrl = databaseClientUrl(process.env.DATABASE_URL);
// One client/pool per warm serverless instance. Query events are opt-in for local measurements.
export const db = new PrismaClient({
  ...(datasourceUrl ? { datasourceUrl } : {}),
  log: process.env.PERF_QUERY_METRICS === '1' ? [{ emit: 'event', level: 'query' }] : [],
});

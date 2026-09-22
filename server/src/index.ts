import { app } from './app.js';
import { env } from './config/env.js';
import { db } from './database/client.js';
const server = app.listen(env.PORT, env.HOST, () => {
  console.log(`Ouroboros listening on ${env.HOST}:${env.PORT}`);
});
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    server.close(() => {
      void db.$disconnect().then(() => process.exit(0));
    });
  });

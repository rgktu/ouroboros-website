# Supabase deployment

The application keeps its existing server-side auth, permissions, audit log and API contract. Supabase provides the shared PostgreSQL database and private file storage.

## Environment variables

Set these on the server deployment (Vercel Function or the backend host):

```text
DATABASE_URL=the Supabase PostgreSQL connection string
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=the Supabase secret key
SESSION_SECRET=a-new-random-secret-with-at-least-32-characters
CLIENT_URL=https://<public-application-origin>
```

Never expose `SUPABASE_SERVICE_ROLE_KEY` or place it in client-side `VITE_*` variables.

The existing Prisma migrations can be applied to the Supabase PostgreSQL database:

```sh
npm run generate
npm run db:migrate
npm run db:seed
```

Set `INITIAL_ADMIN_NAME` and `INITIAL_ADMIN_PASSWORD` only for the first seed when the database has no user yet.

## Storage

In Supabase Dashboard, open **Storage**, create a bucket named `private-uploads`, and leave it **private**. The server uses the service-role key to upload, download and remove objects after checking the existing application permissions.

No public bucket or public URL is required.

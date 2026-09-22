import { z } from 'zod';

function supabaseProjectUrl(databaseUrl: string | undefined) {
  if (!databaseUrl) return undefined;
  try {
    const database = new URL(databaseUrl);
    const directRef = /^db\.([a-z0-9]{20})\.supabase\.co$/.exec(database.hostname)?.[1];
    const poolerRef = /^[a-z0-9-]+\.pooler\.supabase\.com$/.test(database.hostname)
      ? /^.+\.([a-z0-9]{20})$/.exec(decodeURIComponent(database.username))?.[1]
      : undefined;
    const ref = directRef ?? poolerRef;
    return ref ? `https://${ref}.supabase.co` : undefined;
  } catch {
    return undefined;
  }
}

export function parseEnvironment(input: Record<string, string | undefined>) {
  const values = { ...input };
  if (!values.CLIENT_URL?.trim() && input.VERCEL === '1') {
    const host =
      input.VERCEL_ENV === 'preview'
        ? input.VERCEL_URL
        : input.VERCEL_PROJECT_PRODUCTION_URL || input.VERCEL_URL;
    if (host) values.CLIENT_URL = `https://${host}`;
  }
  if (
    !values.SUPABASE_URL?.trim() &&
    (input.NODE_ENV === 'production' || input.SUPABASE_SERVICE_ROLE_KEY)
  )
    values.SUPABASE_URL = supabaseProjectUrl(input.DATABASE_URL);
  const optionalValue = <T extends z.ZodTypeAny>(schema: T) =>
    z.preprocess((value) => (value === '' ? undefined : value), schema.optional());
  const schema = z
    .object({
      DATABASE_URL: z
        .string()
        .url()
        .refine(
          (value) => /^postgres(?:ql)?:\/\//.test(value),
          'PostgreSQL connection string required',
        ),
      SESSION_SECRET: z.string().min(32, 'At least 32 random characters required'),
      CLIENT_URL: z.string().url().default('http://localhost:5173'),
      PORT: z.coerce.number().int().min(1).max(65535).default(3001),
      HOST: z.string().default(input.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1'),
      NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
      UPLOAD_DIR: z.string().default('server/uploads'),
      SUPABASE_URL: optionalValue(z.string().url()),
      SUPABASE_SERVICE_ROLE_KEY: optionalValue(z.string().min(20)),
      TRUST_PROXY: z.coerce
        .number()
        .int()
        .min(0)
        .max(5)
        .default(input.VERCEL === '1' ? 1 : 0),
    })
    .superRefine((env, ctx) => {
      const issue = (key: string, message: string) =>
        ctx.addIssue({ code: 'custom', path: [key], message });
      if (env.SESSION_SECRET.includes('REPLACE_'))
        issue('SESSION_SECRET', 'Replace the placeholder with a random secret');
      if (env.NODE_ENV === 'production') {
        if (!env.CLIENT_URL.startsWith('https://'))
          issue('CLIENT_URL', 'Set the public HTTPS address of the application');
        if (!env.SUPABASE_URL) issue('SUPABASE_URL', 'Required for persistent production uploads');
        if (!env.SUPABASE_SERVICE_ROLE_KEY)
          issue('SUPABASE_SERVICE_ROLE_KEY', 'Required for persistent production uploads');
      }
      if (Boolean(env.SUPABASE_URL) !== Boolean(env.SUPABASE_SERVICE_ROLE_KEY))
        issue('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY', 'Set both storage variables together');
    });
  const result = schema.safeParse(values);
  if (!result.success) {
    // Report variable names and validation hints, never supplied secret values.
    throw new Error(
      `Server configuration incomplete. Set Environment Variables and redeploy:\n${result.error.issues
        .map((issue) => `- ${issue.path.join('.')}: ${issue.message}`)
        .join('\n')}`,
    );
  }
  return result.data;
}

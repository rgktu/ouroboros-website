import { z } from 'zod';

export function parseEnvironment(input: Record<string, string | undefined>) {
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
  const result = schema.safeParse(input);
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

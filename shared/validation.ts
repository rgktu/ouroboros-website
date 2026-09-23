import { z } from 'zod';
import type { Field, Resource } from './resources.js';
export const amountSchema = z.coerce
  .number()
  .finite()
  .min(0)
  .max(999999999999.99)
  .refine(
    (v) => Math.abs(Math.round(v * 100) - v * 100) < 0.01,
    'Höchstens zwei Nachkommastellen.',
  );

function fieldSchema(field: Field): z.ZodTypeAny {
  let schema: z.ZodTypeAny;
  switch (field.kind) {
    case 'url':
      schema = z
        .string()
        .trim()
        .max(2048)
        .url('Bitte eine gültige URL eingeben.')
        .refine((value) => {
          try {
            const url = new URL(value);
            return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
          } catch {
            return false;
          }
        }, 'Nur HTTP- oder HTTPS-Links ohne Zugangsdaten sind erlaubt.');
      break;
    case 'reference':
      schema = z.string().uuid('Bitte einen gültigen Eintrag auswählen.');
      break;
    case 'rank':
      schema = z.coerce.number().int().min(1).max(12);
      break;
    case 'number':
      schema = z.coerce
        .number()
        .int()
        .min(field.key === 'year' ? 2020 : 1)
        .max(field.max ?? 1000000);
      break;
    case 'money':
      schema = amountSchema;
      break;
    case 'date':
      schema = z
        .string()
        .refine(
          (v) =>
            /^\d{4}-\d{2}-\d{2}(T.*)?$/.test(v) &&
            z.string().date().safeParse(v.slice(0, 10)).success &&
            !Number.isNaN(Date.parse(v)),
          'Bitte ein gültiges Datum eingeben.',
        )
        .transform((v) => new Date(v));
      break;
    case 'select':
      schema = z.enum(field.options as [string, ...string[]]);
      break;
    default:
      schema = z
        .string()
        .trim()
        .max(field.kind === 'textarea' ? 20000 : field.kind === 'phone' ? 40 : 200);
      if (field.required) schema = (schema as z.ZodString).min(1, 'Dieses Feld ist erforderlich.');
  }
  if (field.default !== undefined) schema = schema.default(field.default);
  else if (!field.required)
    schema = z.preprocess(
      (v) => (v === '' || (field.kind === 'reference' && typeof v === 'string' && !v.trim()) ? null : v),
      schema.nullable().optional(),
    );
  return schema;
}

export function resourceSchema(resource: Resource, partial = false) {
  const shape = Object.fromEntries(resource.fields.map((f) => [f.key, fieldSchema(f)]));
  const schema = z.object(shape).strict();
  return partial ? schema.partial() : schema;
}
export const passwordSchema = z
  .string()
  .min(12, 'Das Passwort benötigt mindestens 12 Zeichen.')
  .max(128);
export const nameSchema = z.string().trim().min(2).max(100);
export const idSchema = z.string().uuid();
export const listQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),

    q: z
      .preprocess(
        (value) => (value === '' ? undefined : value),
        z.string().max(200).optional(),
      ),

    status: z
      .preprocess(
        (value) => (value === '' ? undefined : value),
        z.string().max(40).optional(),
      ),

    routeId: z.preprocess(
      (value) => (value === '' ? undefined : value),
      idSchema.optional(),
    ),

    factionId: z.preprocess(
      (value) => (value === '' ? undefined : value),
      idSchema.optional(),
    ),

    familyId: z.preprocess(
      (value) => (value === '' ? undefined : value),
      idSchema.optional(),
    ),

    civilianId: z.preprocess(
      (value) => (value === '' ? undefined : value),
      idSchema.optional(),
    ),

    memberId: z.preprocess(
      (value) => (value === '' ? undefined : value),
      idSchema.optional(),
    ),

    week: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.coerce.number().int().min(1).max(53).optional(),
    ),

    year: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.coerce.number().int().min(2020).max(2200).optional(),
    ),

    rank: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.coerce.number().int().min(1).max(12).optional(),
    ),

    relationship: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.string().max(40).optional(),
    ),

    hasContact: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.enum(['yes', 'no']).optional(),
    ),

    hasBusiness: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.enum(['yes', 'no']).optional(),
    ),

    from: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.string().date().optional(),
    ),

    to: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.string().date().optional(),
    ),
  })
  .strip();

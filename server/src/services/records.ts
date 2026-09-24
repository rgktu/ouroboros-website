import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { db } from '../database/client.js';
import { resourceMap, type Resource } from '../../../shared/resources.js';
import type { SessionUser } from '../../../shared/permissions.js';
import { amountSchema, listQuerySchema, resourceSchema } from '../../../shared/validation.js';
import { can, demand } from '../permissions/access.js';
import { AppError } from '../utils/errors.js';
import { audit } from './audit.js';

export type Row = Record<string, unknown> & { id: string; name: string; status: string };
export function publishedFilter(resource: Resource, actor: SessionUser) {
  return ['info-rules', 'info-concept'].includes(resource.key) && !can(actor, `${resource.key}.manage`)
    ? { status: 'AKTIV' }
    : {};
}
// This boundary adapts Prisma's generated delegates to the fixed resource catalogue.
// Request data never controls a model name or an unvalidated column.
interface Delegate {
  findMany(args: object): Promise<Row[]>;
  findFirst(args: object): Promise<Row | null>;
  count(args: object): Promise<number>;
  create(args: object): Promise<Row>;
  update(args: object): Promise<Row>;
}
export function repository(resource: Resource, tx: Prisma.TransactionClient = db): Delegate {
  const key = resource.model[0].toLowerCase() + resource.model.slice(1);
  return (tx as unknown as Record<string, Delegate>)[key];
}
export async function findRecord(
  resource: Resource,
  id: string,
  tx: Prisma.TransactionClient = db,
) {
  const record = await repository(resource, tx).findFirst({ where: { id, deletedAt: null } });
  if (!record) throw new AppError(404, 'NOT_FOUND', 'Dieser Eintrag ist nicht mehr verfügbar.');
  return record;
}
export function mayReference(actor: SessionUser, target: string) {
  return can(actor, `${target}.view`) || (target === 'members' && can(actor, 'members.lookup'));
}
async function validateReferences(
  resource: Resource,
  data: Record<string, unknown>,
  actor: SessionUser,
  tx: Prisma.TransactionClient,
  before?: Row,
) {
  for (const field of resource.fields.filter((f) => f.kind === 'reference')) {
    const id = data[field.key];
    if (!id || id === before?.[field.key]) continue;
    if (!mayReference(actor, field.ref!))
      throw new AppError(403, 'FORBIDDEN', 'Keine Berechtigung für diese Zuordnung.');
    if (field.ref === 'users') {
      if (!(await tx.user.findFirst({ where: { id: String(id), status: 'AKTIV' } })))
        throw new AppError(400, 'REFERENCE', 'Der Zugang ist nicht verfügbar.');
    } else await findRecord(resourceMap[field.ref!], String(id), tx);
  }
}

export async function decorate(
  resource: Resource,
  rows: Row[],
  actor: SessionUser,
): Promise<Row[]> {
  const results: (Row & { _labels: Record<string, string> })[] = rows.map((row) => ({
    ...row,
    _labels: {},
  }));
  for (const field of resource.fields.filter((f) => f.kind === 'reference')) {
    if (!mayReference(actor, field.ref!)) {
      for (const row of results) delete row[field.key];
      continue;
    }
    const ids = [...new Set(rows.map((r) => r[field.key]).filter(Boolean))] as string[];
    if (!ids.length) continue;
    const values =
      field.ref === 'users'
        ? (
            await db.user.findMany({
              where: { id: { in: ids } },
              select: { id: true, icName: true },
            })
          ).map((u) => ({ id: u.id, name: u.icName }))
        : await repository(resourceMap[field.ref!]).findMany({
            where: { id: { in: ids } },
            select: { id: true, name: true },
          });
    const names = new Map(values.map((v) => [v.id, v.name]));
    for (const row of results)
      if (row[field.key])
        row._labels[field.key] = names.get(String(row[field.key])) ?? 'Archivierter Eintrag';
  }
  if (resource.images && resource.key !== 'factions' && results.length) {
    const attachments = await db.attachment.findMany({
      where: {
        entityType: resource.key,
        entityId: { in: results.map((r) => r.id) },
        deletedAt: null,
      },
      orderBy: { createdAt: 'asc' },
      select: { id: true, originalName: true, mimeType: true, size: true, entityId: true },
    });
    for (const row of results) {
      const list = attachments.filter((a) => a.entityId === row.id);
      (row as Record<string, unknown>)._attachments = list;
      (row as Record<string, unknown>)._cover = list.find((a) => a.mimeType.startsWith('image/'))?.id ?? null;
    }
  }
  if (resource.key === 'factions' && results.length) {
    const factionIds = results.map((row) => row.id);
    const [contacts, information, logos, colors] = await Promise.all([
      db.factionContact.groupBy({
        by: ['factionId'],
        where: { factionId: { in: factionIds }, deletedAt: null },
        _count: { _all: true },
      }),
      db.factionInformation.groupBy({
        by: ['factionId'],
        where: { factionId: { in: factionIds }, deletedAt: null },
        _count: { _all: true },
      }),
      db.factionLogo.findMany({
        where: { factionId: { in: factionIds } },
        select: { id: true, factionId: true },
      }),
      db.factionColor.findMany({
        where: { factionId: { in: factionIds } },
        orderBy: { position: 'asc' },
        select: { id: true, factionId: true, name: true, hex: true },
      }),
    ]);
    for (const row of results) row._logo = logos.find((logo) => logo.factionId === row.id)?.id ?? null;
    for (const row of results)
      row.colors = colors.filter((c) => c.factionId === row.id).map((c) => ({ id: c.id, name: c.name, hex: c.hex }));
    for (const row of results)
      row._counts = {
        contacts: contacts.find((c) => c.factionId === row.id)?._count._all ?? 0,
        information: information.find((c) => c.factionId === row.id)?._count._all ?? 0,
      };
  }
  if (resource.key === 'contributions')
    for (const row of results)
      row.outstanding =
        row.status === 'BEFREIT'
          ? '0'
          : new Prisma.Decimal(String(row.expected)).minus(String(row.received)).toString();
  if (resource.key === 'sanctions')
    for (const row of results)
      row.outstanding = new Prisma.Decimal(String(row.amount))
        .minus(String(row.received ?? 0))
        .toString();
  if (resource.group === 'info') {
    const authors = await db.user.findMany({
      where: {
        id: {
          in: [
            ...new Set(
              rows.map((r) => r.createdBy).filter((id): id is string => typeof id === 'string'),
            ),
          ],
        },
      },
      select: { id: true, icName: true },
    });
    for (const row of results)
      row.authorName = authors.find((a) => a.id === row.createdBy)?.icName ?? 'Unbekannt';
  }
  return results;
}

export async function listRecords(resource: Resource, input: unknown, actor: SessionUser) {
  const { page, pageSize, q, from, to, hasContact, hasBusiness, ...filters } =
    listQuerySchema.parse(input);
  const where: Record<string, unknown> = { deletedAt: null };
  if (q) {
    const fields = [
      'name',
      ...resource.fields
        .filter((f) => ['text', 'phone', 'textarea'].includes(f.kind))
        .map((f) => f.key),
    ];
    where.OR = [...new Set(fields)].map((key) => ({ [key]: { contains: q, mode: 'insensitive' } }));
  }
  for (const [key, value] of Object.entries(filters))
    if (
      value !== undefined &&
      (resource.fields.some((f) => f.key === key) ||
        (key === 'rank' && ['sanctions', 'contributions'].includes(resource.key)))
    )
      where[key] = value;
  if (from || to)
    where.createdAt = {
      ...(from ? { gte: new Date(from) } : {}),
      ...(to ? { lt: new Date(new Date(to).getTime() + 86400000) } : {}),
    };
  if (resource.key === 'factions') {
    if (hasContact)
      where.FactionContact_factionId = {
        [hasContact === 'yes' ? 'some' : 'none']: { deletedAt: null },
      };
    if (hasBusiness)
      where.FactionBusiness_factionId = {
        [hasBusiness === 'yes' ? 'some' : 'none']: { deletedAt: null },
      };
  }
  Object.assign(where, publishedFilter(resource, actor));
  // Independent reads: the previous READ COMMITTED transaction did not provide
  // a shared snapshot, but held a pooled connection and added BEGIN/COMMIT roundtrips.
  const [rows, total] = await Promise.all([
      repository(resource).findMany({
        where,
        orderBy:
          resource.key === 'info-rules'
            ? [{ position: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }]
            : { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      repository(resource).count({ where }),
    ]);
  let summary;
  if (resource.key === 'contributions') {
    // Week totals remain stable when the member list is searched or filtered.
    const filter: Prisma.WeeklyContributionWhereInput = { deletedAt: null, ...(filters.week ? { week: filters.week } : {}), ...(filters.year ? { year: filters.year } : {}) };
    const [totals, unpaid, open, completed] = await Promise.all([
      db.weeklyContribution.aggregate({ where: filter, _sum: { received: true } }),
      db.weeklyContribution.aggregate({
        where: { AND: [filter, { status: { not: 'BEFREIT' } }] },
        _sum: { expected: true, received: true },
      }),
      db.weeklyContribution.count({
        where: { AND: [filter, { status: { in: ['OFFEN', 'TEILWEISE'] } }] },
      }),
      db.weeklyContribution.count({ where: { AND: [filter, { status: 'ERHALTEN' }] } }),
    ]);
    const received = totals._sum.received ?? new Prisma.Decimal(0);
    // An exemption waives the remaining debt; previously booked payments stay in the ledger.
    const expected = (unpaid._sum.expected ?? new Prisma.Decimal(0)).plus(received).minus(unpaid._sum.received ?? 0);
    const weekTotal = await db.weeklyContribution.count({ where: filter });
    summary = {
      expected: expected.toString(),
      fulfilled: expected.gt(0) ? Number(received.div(expected).mul(100).toFixed(1)) : weekTotal ? 100 : 0,
      weekTotal,
      open,
      completed,
      outstanding: (unpaid._sum.expected ?? new Prisma.Decimal(0))
        .minus(unpaid._sum.received ?? 0)
        .toString(),
      received: totals._sum.received?.toString() ?? '0',
    };
  }
  return {
    items: await decorate(resource, rows, actor),
    total,
    page,
    pageSize,
    ...(summary ? { summary } : {}),
  };
}

export function contributionState(
  expected: Prisma.Decimal,
  received: Prisma.Decimal,
  exempt: boolean,
) {
  if (received.greaterThan(expected))
    throw new AppError(
      400,
      'AMOUNT',
      'Der erhaltene Betrag darf den Sollbetrag nicht übersteigen.',
    );
  if (exempt) return 'BEFREIT';
  return received.greaterThanOrEqualTo(expected)
    ? 'ERHALTEN'
    : received.greaterThan(0)
      ? 'TEILWEISE'
      : 'OFFEN';
}
export async function recordSanctionPayment(id: string, input: unknown, actor: SessionUser) {
  const { amount } = z.object({ amount: amountSchema.refine((value) => value > 0, 'Der Zahlungsbetrag muss größer als null sein.') }).strict().parse(input);
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'sanctions' + id}))`;
    const before = await findRecord(resourceMap.sanctions, id, tx);
    const outstanding = new Prisma.Decimal(String(before.amount)).minus(String(before.received ?? 0));
    const payment = new Prisma.Decimal(amount);
    if (payment.greaterThan(outstanding))
      throw new AppError(400, 'AMOUNT', 'Die Zahlung darf den offenen Betrag nicht übersteigen.');
    const received = new Prisma.Decimal(String(before.received ?? 0)).plus(payment);
    const status = received.greaterThanOrEqualTo(String(before.amount)) ? 'BEZAHLT' : 'OFFEN';
    const previousReceivedAt = before.receivedAt instanceof Date ? before.receivedAt : null;
    const after = await tx.sanction.update({
      where: { id },
      data: {
        received,
        status,
        receivedAt: status === 'BEZAHLT' ? new Date() : previousReceivedAt,
        completedAt: status === 'BEZAHLT' ? new Date() : null,
        processedBy: actor.icName,
      },
    });
    await tx.sanctionPayment.create({
      data: { sanctionId: id, amount: payment, recordedBy: actor.id },
    });
    await audit(tx, actor, {
      action: status === 'BEZAHLT' ? 'SANCTION_PAID' : 'SANCTION_PAYMENT',
      area: 'sanctions',
      entityType: 'sanctions',
      entityId: id,
      description: `Zahlung für Sanktion „${after.name}“ eingetragen.`,
      before,
      after,
    });
    return after;
  });
}
async function applyBusinessRules(
  resource: Resource,
  data: Record<string, unknown>,
  actor: SessionUser,
  tx: Prisma.TransactionClient,
  before?: Row,
) {
  const merged = { ...before, ...data };
  if (['warden-tasks', 'money-tasks'].includes(resource.key)) {
    data.completedAt = merged.status === 'ERLEDIGT' ? (before?.completedAt ?? new Date()) : null;
  }
  if (
    merged.startsAt &&
    merged.endsAt &&
    new Date(String(merged.startsAt)) > new Date(String(merged.endsAt))
  )
    throw new AppError(400, 'DATE_RANGE', 'Das Ende muss nach dem Beginn liegen.');
  if (['contributions', 'sanctions'].includes(resource.key)) {
    const member = await tx.member.findFirst({
      where: { id: String(merged.memberId), deletedAt: null },
    });
    if (!member) throw new AppError(400, 'REFERENCE', 'Das Mitglied ist nicht verfügbar.');
    if (!before || data.memberId) data.rank = member.rank;
    if (resource.key === 'sanctions' && !before) {
      data.name = `${member.name}${merged.reason ? ` · ${String(merged.reason)}` : ''}`;
      data.received = 0;
      data.status = 'OFFEN';
    }
    if (resource.key === 'contributions') {
      validateWeek(Number(merged.year), Number(merged.week));
      data.name = `${member.name} · KW ${merged.week}/${merged.year}`;
      data.status = contributionState(
        new Prisma.Decimal(String(merged.expected)),
        new Prisma.Decimal(String(merged.received)),
        merged.status === 'BEFREIT',
      );
      if (
        !before ||
        String(before.received) !== String(merged.received) ||
        before.status !== data.status
      ) {
        data.receivedAt = Number(merged.received) > 0 ? new Date() : null;
        data.processedBy = actor.icName;
        data.completedAt = data.status === 'ERHALTEN' ? new Date() : null;
      }
    } else if (resource.key === 'sanctions' && merged.status === 'BEZAHLT') {
      data.received = merged.amount;
      data.completedAt = new Date();
      data.receivedAt = new Date();
      data.processedBy = actor.icName;
    } else if (merged.status !== before?.status) {
      data.completedAt = ['BEZAHLT', 'ERLEDIGT', 'AUFGEHOBEN'].includes(String(merged.status))
        ? new Date()
        : null;
      data.receivedAt = merged.status === 'BEZAHLT' ? new Date() : null;
      data.processedBy = actor.icName;
    }
  }
  if (!before && resource.key === 'info-vehicles') {
    data.name = 'Fahrzeug';
    data.model = 'Nicht angegeben';
  }
  if (!before && resource.key === 'info-properties') {
    data.name = `Anwesen ${String(merged.postalCode)}`;
    data.location = String(merged.postalCode);
  }
  if (!before && resource.key === 'info-concept') data.name = 'Konzept';
  if (resource.key === 'faction-members') {
    data.name = `${String(merged.firstName || '').trim()} ${String(merged.lastName || '').trim()}`.trim() || 'Mitglied';
  }
}
const eventPrefixes: Record<string, string> = {
  routes: 'ROUTE',
  families: 'FAMILY',
  civilians: 'CIVILIAN',
  factions: 'FACTION',
  'faction-information': 'FACTION_INFO',
  'faction-contacts': 'FACTION_CONTACT',
  'faction-businesses': 'FACTION_BUSINESS',
  'faction-routes': 'FACTION_ROUTE',
  'faction-members': 'FACTION_MEMBER',
  'faction-clothing': 'FACTION_CLOTHING',
  sanctions: 'SANCTION',
  contributions: 'CONTRIBUTION',
  agreements: 'AGREEMENT',
};
export async function saveRecord(
  resource: Resource,
  input: unknown,
  actor: SessionUser,
  id?: string,
  receiveAll = false,
  payment?: { amount?: number; note?: string },
) {
  demand(actor, `${resource.key}.manage`);
  const rawInput = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  const colors = rawInput.colors;
  const { colors: _, ...cleanInput } = rawInput;
  const parsed = resourceSchema(resource, Boolean(id)).parse(cleanInput);
  return db.$transaction(async (tx) => {
    if (resource.key === 'contributions' && !id) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(999812)`;
      if (!Object.prototype.hasOwnProperty.call(input, 'expected'))
        parsed.expected = amountSchema.parse((await tx.setting.findUnique({ where: { key: 'weeklyAmount' } }))?.value ?? '50000');
    }
    if (id) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${resource.key + id}))`;
    const before = id ? await findRecord(resource, id, tx) : undefined;
    if (before && resource.key === 'contributions' && (payment || receiveAll)) {
      if (before.status === 'BEFREIT') throw new AppError(400, 'EXEMPT', 'Für befreite Mitglieder ist keine Zahlung offen.');
      const open = new Prisma.Decimal(String(before.expected)).minus(String(before.received));
      if (receiveAll && open.isZero()) return before;
      const amount = receiveAll ? open : new Prisma.Decimal(payment!.amount!);
      if (amount.lte(0) || amount.gt(open)) throw new AppError(400, 'AMOUNT', 'Die Zahlung muss größer als null sein und darf den offenen Betrag nicht übersteigen.');
      parsed.received = new Prisma.Decimal(String(before.received)).plus(amount);
    }
    await validateReferences(resource, parsed, actor, tx, before);
    await applyBusinessRules(resource, parsed, actor, tx, before);
    if (resource.key === 'faction-members') {
      delete (parsed as Record<string, unknown>).name;
    }
    const after = id
      ? await repository(resource, tx).update({ where: { id }, data: parsed })
      : await repository(resource, tx).create({ data: { ...parsed, createdBy: actor.id } });
    if (resource.key === 'factions' && Array.isArray(colors)) {
      const rawColors = colors as { name?: string; hex?: string }[];
      const validColors = rawColors
        .filter((c) => c && typeof c === 'object')
        .map((c, i) => ({
          name: String(c.name || '').trim() || 'Farbe',
          hex: String(c.hex || '#000000').trim(),
          position: i,
        }));
      await tx.factionColor.deleteMany({ where: { factionId: after.id } });
      if (validColors.length > 0) {
        await tx.factionColor.createMany({
          data: validColors.map((c) => ({
            factionId: after.id,
            name: c.name,
            hex: c.hex,
            position: c.position,
          })),
        });
      }
    }
    if (resource.key === 'contributions') {
      const delta = new Prisma.Decimal(String(after.received)).minus(String(before?.received ?? 0));
      if (!delta.isZero())
        await tx.contributionPayment.create({
          data: { contributionId: after.id, amount: delta, recordedBy: actor.id, note: payment?.note },
        });
    }
    if (resource.key === 'sanctions') {
      const delta = new Prisma.Decimal(String(after.received)).minus(String(before?.received ?? 0));
      if (!delta.isZero())
        await tx.sanctionPayment.create({
          data: { sanctionId: after.id, amount: delta, recordedBy: actor.id },
        });
    }
    let action = `${eventPrefixes[resource.key] ?? resource.model.toUpperCase()}_${id ? 'UPDATE' : 'CREATE'}`;
    if (payment) action = 'CONTRIBUTION_PAYMENT';
    if (resource.key === 'faction-information' && !id) action = 'FACTION_INFO_ADD';
    if (resource.key === 'sanctions' && after.status === 'BEZAHLT' && before?.status !== 'BEZAHLT')
      action = 'SANCTION_PAID';
    if (
      resource.key === 'contributions' &&
      after.status === 'ERHALTEN' &&
      before?.status !== 'ERHALTEN'
    )
      action = 'CONTRIBUTION_RECEIVED';
    const displayName = after.name ?? `${(after as any).firstName ?? ''} ${(after as any).lastName ?? ''}`.trim();
    await audit(tx, actor, {
      action,
      area: resource.key,
      entityType: resource.key,
      entityId: after.id,
      description: `${resource.singular} „${displayName}“ ${id ? 'aktualisiert' : 'erstellt'}.`,
      before,
      after: payment ? { ...after, paymentNote: payment.note ?? null } : after,
    });
    return after;
  });
}
export async function archiveRecord(resource: Resource, id: string, actor: SessionUser) {
  return db.$transaction(async (tx) => {
    const before = await findRecord(resource, id, tx);
    const after = await repository(resource, tx).update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    await audit(tx, actor, {
      action: `${eventPrefixes[resource.key] ?? resource.model.toUpperCase()}_DELETE`,
      area: resource.key,
      entityType: resource.key,
      entityId: id,
      description: `${resource.singular} „${before.name}“ archiviert.`,
      before,
      after,
    });
    return { ok: true };
  });
}
export function validateWeek(year: number, week: number) {
  // ISO week 53 exists only when Dec 28 belongs to week 53.
  const d = new Date(Date.UTC(year, 11, 28));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const count = Math.ceil(((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
  if (week > count)
    throw new AppError(400, 'WEEK', 'Diese Kalenderwoche existiert in diesem Jahr nicht.');
}
export async function options(target: string, q: string, actor: SessionUser, page = 1) {
  if (!mayReference(actor, target)) demand(actor, `${target}.view`);
  if (target === 'users')
    return db.user
      .findMany({
        where: { status: 'AKTIV', icName: { contains: q, mode: 'insensitive' } },
        select: { id: true, icName: true, rankId: true },
        take: 50,
        skip: (page - 1) * 50,
        orderBy: { icName: 'asc' },
      })
      .then((users) => users.map((u) => ({ id: u.id, name: u.icName, rank: u.rankId })));
  const resource = resourceMap[target];
  if (!resource) throw new AppError(404, 'NOT_FOUND', 'Bereich nicht gefunden.');
  return repository(resource).findMany({
    where: {
      deletedAt: null,
      ...publishedFilter(resource, actor),
      name: { contains: q, mode: 'insensitive' },
    },
    select: { id: true, name: true, ...(target === 'members' ? { rank: true } : {}) },
    take: 50,
    skip: (page - 1) * 50,
    orderBy: { name: 'asc' },
  });
}

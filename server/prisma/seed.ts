import { db } from '../src/database/client.js';
import { ranks, permissionNames, rankPermissions } from '../../shared/permissions.js';
import { hashPassword, normalizeName } from '../src/auth/password.js';
import { nameSchema, passwordSchema } from '../../shared/validation.js';
import { audit } from '../src/services/audit.js';
import { chatChannels } from '../../shared/chats.js';
import { connectForSeed } from '../src/database/connection.js';

export const factionSeeds = [
  ['Black Phytons', '@Pythons | Thomas'], ['Black M.S. Syndikate', '@NRW x Martin Snow'],
  ['Bloodline', '@Bloodline x Benno Becker'], ['Bounty Hunter Grove', '@NRW x Elite_Jason'],
  ['Eloah Cartel', '@Brook Grey'], ['Kurtlar', '@Kurtlar x AlpiAbi'], ['La Fenice', '@Mercedes'],
  ['Nemora Cartel', '@MC_snuzzer'], ['Niners', '@Jxremy53'], ['Ophelia', '@Enzo Castillo'],
  ['Saints', '@Roland'], ['The Golden Order', '@TGO x Zumbe Mendez'], ['Twenty Eight Criminals', '@[1]'],
  ['Viper Brotherhood MC', '@Viper x Jayce Hunter'], ['Vaynaklı', '@Amo Jr. Ring'], ['Vagos', '@DOM'],
];
export async function seed() {
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(812812)`;
    for (const channel of chatChannels) await tx.chatChannel.upsert({ where: { key: channel.key }, create: channel, update: { name: channel.name, description: channel.description } });
    await tx.permission.createMany({ data: permissionNames.map((name) => ({ name })), skipDuplicates: true });
    for (const [index, name] of ranks.entries()) {
      const rankId = index + 1;
      await tx.rank.upsert({ where: { id: rankId }, create: { id: rankId, name }, update: { name } });
    }
    await tx.rolePermission.deleteMany({ where: { rankId: { in: ranks.map((_, index) => index + 1) } } });
    await tx.rolePermission.createMany({ data: ranks.flatMap((_, index) => rankPermissions(index + 1).map((permissionName) => ({ rankId: index + 1, permissionName }))) });
    // A persistent marker prevents reseeding renamed or archived faction records.
    const seeded = await tx.setting.findUnique({ where: { key: 'factionsSeeded' } });
    if (!seeded) {
      await tx.faction.createMany({ data: factionSeeds.map(([name, leadership]) => ({ name, leadership })), skipDuplicates: true });
      await tx.setting.create({ data: { key: 'factionsSeeded', value: 'true' } });
    }
    await tx.setting.upsert({ where: { key: 'weeklyAmount' }, create: { key: 'weeklyAmount', value: '50000' }, update: {} });
    await tx.setting.upsert({ where: { key: 'notice' }, create: { key: 'notice', value: '' }, update: {} });
  }, { maxWait: 30000, timeout: 60000 });
  if (await db.user.count() === 0) {
    if (!process.env.INITIAL_ADMIN_NAME || !process.env.INITIAL_ADMIN_PASSWORD) throw new Error('Set INITIAL_ADMIN_NAME and INITIAL_ADMIN_PASSWORD before the first seed.');
    const icName = nameSchema.parse(process.env.INITIAL_ADMIN_NAME);
    const passwordHash = await hashPassword(passwordSchema.parse(process.env.INITIAL_ADMIN_PASSWORD));
    await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(812812)`;
      if (await tx.user.count()) return;
      const user = await tx.user.create({ data: { icName, normalizedName: normalizeName(icName), passwordHash, rankId: 12, mustChangePassword: true, isProtected: normalizeName(icName) === 'jordann blackwood' } });
      await audit(tx, null, { action: 'ACCOUNT_CREATE', area: 'users', entityType: 'users', entityId: user.id, description: `Erster Leadership-Zugang für ${icName} angelegt.` });
    }, { maxWait: 30000, timeout: 60000 });
  }
}
if (process.argv[1]?.replaceAll('\\', '/').endsWith('/seed.ts')) {
  connectForSeed(db)
    .then(() => seed())
    .then(() => console.log('Ranks, permissions, factions and bootstrap verified.'))
    .catch((error: unknown) => { console.error(error instanceof Error ? error.message : 'Seed failed'); process.exitCode = 1; })
    .finally(() => db.$disconnect());
}

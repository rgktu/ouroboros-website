import { writeFileSync, mkdirSync } from 'node:fs';
import { resources as activeResources, retiredResources } from '../shared/resources.js';
const resources = [...activeResources, ...retiredResources];

// Generates explicit, reviewable Prisma models from the shared field catalogue.
const inverses: Record<string, string[]> = { User: [] };
for (const resource of resources) inverses[resource.model] = [];
const models = resources.map((resource) => {
  const fields = resource.fields.map((f) => {
    const required = f.required || f.default !== undefined;
    const nullable = required ? '' : '?';
    let type = ['money'].includes(f.kind)
      ? 'Decimal'
      : ['rank', 'number'].includes(f.kind)
        ? 'Int'
        : f.kind === 'date'
          ? 'DateTime'
          : 'String';
    type += nullable;
    let suffix =
      f.kind === 'money' ? ' @db.Decimal(14, 2)' : f.kind === 'reference' ? ' @db.Uuid' : '';
    if (f.default !== undefined) suffix += ` @default(${JSON.stringify(f.default)})`;
    if (f.key === 'userId') suffix += ' @unique';
    let line = `  ${f.key} ${type}${suffix}`;
    if (f.kind === 'reference') {
      const target = f.ref === 'users' ? 'User' : resources.find((r) => r.key === f.ref)!.model;
      const relation = `${resource.model}_${f.key}`;
      line += `\n  ${f.key.slice(0, -2)} ${target}${nullable} @relation("${relation}", fields: [${f.key}], references: [id], onDelete: Restrict)`;
      inverses[target].push(
        `  ${relation} ${resource.model}${f.key === 'userId' ? '?' : '[]'} @relation("${relation}")`,
      );
    }
    return line;
  });
  if (!resource.fields.some((f) => f.key === 'name')) fields.push('  name String');
  if (['contributions', 'sanctions'].includes(resource.key))
    fields.push(
      '  rank Int',
      '  receivedAt DateTime?',
      '  processedBy String?',
      '  completedAt DateTime?',
    );
  if (resource.key === 'contributions') fields.push('  payments ContributionPayment[]');
  if (resource.key === 'factions') fields.push('  logo FactionLogo?');
  const unique =
    resource.key === 'contributions'
      ? ['  @@unique([memberId, week, year])']
      : resource.key === 'faction-routes'
        ? ['  @@unique([factionId, routeId])']
        : resource.key === 'factions'
          ? ['  @@unique([name])']
          : [];
  return {
    name: resource.model,
    text: [
      `model ${resource.model} {`,
      '  id String @id @default(uuid()) @db.Uuid',
      ...fields,
      '  createdAt DateTime @default(now())',
      '  updatedAt DateTime @updatedAt',
      '  deletedAt DateTime?',
      '  createdBy String?',
      ...resource.fields.filter((f) => f.kind === 'reference').map((f) => `  @@index([${f.key}])`),
      '  @@index([status, deletedAt, createdAt])',
      ...unique,
    ],
  };
});
const base = `generator client {
  provider = "prisma-client-js"
}
datasource db {
  provider = "postgresql"
  url = env("DATABASE_URL")
}
model Rank {
  id Int @id
  name String @unique
  users User[]
  permissions RolePermission[]
}
model Permission {
  name String @id
  roles RolePermission[]
  users UserPermission[]
}
model RolePermission {
  rankId Int
  permissionName String
  rank Rank @relation(fields: [rankId], references: [id], onDelete: Cascade)
  permission Permission @relation(fields: [permissionName], references: [name], onDelete: Cascade)
  @@id([rankId, permissionName])
}
model UserPermission {
  userId String @db.Uuid
  permissionName String
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)
  permission Permission @relation(fields: [permissionName], references: [name], onDelete: Cascade)
  @@id([userId, permissionName])
}
model User {
  id String @id @default(uuid()) @db.Uuid
  icName String
  normalizedName String @unique
  passwordHash String
  rankId Int
  rank Rank @relation(fields: [rankId], references: [id])
  status String @default("AKTIV")
  mustChangePassword Boolean @default(true)
  isProtected Boolean @default(false)
  note String?
  createdBy String?
  lastLogin DateTime?
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  sessions Session[]
  permissions UserPermission[]
  auditLogs AuditLog[]
  chatMessages ChatMessage[]
  chatParticipants ChatParticipant[]
  messageSound Boolean @default(true)
${inverses.User.join('\n')}
  @@index([status, rankId])
}
model Session {
  id String @id @default(uuid()) @db.Uuid
  tokenHash String @unique
  userId String @db.Uuid
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)
  createdAt DateTime @default(now())
  expiresAt DateTime
  @@index([userId])
  @@index([expiresAt])
}
model AuditLog {
  id String @id @default(uuid()) @db.Uuid
  userId String? @db.Uuid
  user User? @relation(fields: [userId], references: [id])
  actorName String
  actorRank Int
  action String
  area String
  entityType String
  entityId String
  description String
  beforeData Json?
  afterData Json?
  createdAt DateTime @default(now())
  @@index([createdAt])
  @@index([entityType, entityId])
  @@index([area, action, actorRank])
}
model Attachment {
  id String @id @default(uuid()) @db.Uuid
  entityType String
  entityId String @db.Uuid
  filename String @unique
  originalName String
  mimeType String
  size Int
  uploadedBy String
  createdAt DateTime @default(now())
  deletedAt DateTime?
  @@index([entityType, entityId])
}
model FactionLogo {
  id String @id @default(uuid()) @db.Uuid
  factionId String @unique @db.Uuid
  faction Faction @relation(fields: [factionId], references: [id], onDelete: Restrict)
  filename String @unique
  originalName String
  mimeType String
  size Int
  uploadedBy String
  createdAt DateTime @default(now())
}
model Setting {
  key String @id
  value String
  updatedAt DateTime @updatedAt
}
model ContributionPayment {
  id String @id @default(uuid()) @db.Uuid
  contributionId String @db.Uuid
  contribution WeeklyContribution @relation(fields: [contributionId], references: [id], onDelete: Restrict)
  amount Decimal @db.Decimal(14, 2)
  recordedBy String
  createdAt DateTime @default(now())
  @@index([contributionId])
  @@index([createdAt])
}
model ChatChannel {
  id          String        @id @default(uuid()) @db.Uuid
  key         String        @unique
  name        String
  description String
  createdAt   DateTime      @default(now())
  messages    ChatMessage[]
  kind        String        @default("GROUP")
  pairKey     String?       @unique
  participants ChatParticipant[]
}

model ChatMessage {
  id        String      @id @default(uuid()) @db.Uuid
  channelId String      @db.Uuid
  channel   ChatChannel @relation(fields: [channelId], references: [id], onDelete: Restrict)
  authorId  String      @db.Uuid
  author    User        @relation(fields: [authorId], references: [id], onDelete: Restrict)
  content   String      @db.VarChar(4000)
  pinned    Boolean     @default(false)
  createdAt DateTime    @default(now())
  sequence  Int         @unique @default(autoincrement())
  attachment ChatAttachment?

  @@index([channelId, createdAt, id])
  @@index([channelId, sequence])
}

model ChatParticipant {
  channelId String @db.Uuid
  userId String @db.Uuid
  channel ChatChannel @relation(fields: [channelId], references: [id], onDelete: Restrict)
  user User @relation(fields: [userId], references: [id], onDelete: Restrict)
  lastReadSequence Int @default(0)
  @@id([channelId, userId])
  @@index([userId])
}

model ChatAttachment {
  id String @id @default(uuid()) @db.Uuid
  messageId String @unique @db.Uuid
  message ChatMessage @relation(fields: [messageId], references: [id], onDelete: Restrict)
  filename String @unique
  originalName String
  mimeType String
  kind String
  size Int
  createdAt DateTime @default(now())
}

`;
mkdirSync('server/prisma', { recursive: true });
writeFileSync(
  'server/prisma/schema.prisma',
  base +
    '\n' +
    models.map((m) => [...m.text, ...inverses[m.name], '}'].join('\n')).join('\n\n') +
    '\n',
);

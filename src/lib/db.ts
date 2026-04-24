import { PrismaClient } from '@prisma/client';

// Singleton pattern — prevents exhausting DB connections during hot reload in dev
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({ log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'] });

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;

// Installation helpers 

export async function getOrCreateInstallation(wixSiteId: string) {
  return prisma.installation.upsert({
    where: { wixSiteId },
    update: {},
    create: { wixSiteId },
  });
}

export async function getInstallation(wixSiteId: string) {
  return prisma.installation.findUnique({ where: { wixSiteId } });
}

// ─── ContactMapping helpers ──────────────────────────────────────────────────

export async function findMappingByWixId(installationId: string, wixContactId: string) {
  return prisma.contactMapping.findUnique({
    where: { installationId_wixContactId: { installationId, wixContactId } },
  });
}

export async function findMappingByHubspotId(installationId: string, hubspotContactId: string) {
  return prisma.contactMapping.findUnique({
    where: { installationId_hubspotContactId: { installationId, hubspotContactId } },
  });
}

export async function upsertContactMapping(data: {
  installationId: string;
  wixContactId: string;
  hubspotContactId: string;
  lastSyncSource: string;
  lastSyncId?: string;
  dedupeLockUntil?: Date;
}) {
  return prisma.contactMapping.upsert({
    where: { installationId_wixContactId: { installationId: data.installationId, wixContactId: data.wixContactId } },
    update: {
      hubspotContactId: data.hubspotContactId,
      lastSyncSource: data.lastSyncSource,
      lastSyncId: data.lastSyncId ?? null,
      lastSyncedAt: new Date(),
      dedupeLockUntil: data.dedupeLockUntil ?? null,
    },
    create: {
      installationId: data.installationId,
      wixContactId: data.wixContactId,
      hubspotContactId: data.hubspotContactId,
      lastSyncSource: data.lastSyncSource,
      lastSyncId: data.lastSyncId ?? null,
      dedupeLockUntil: data.dedupeLockUntil ?? null,
    },
  });
}

// FieldMapping helpers 

export async function getFieldMappings(installationId: string) {
  return prisma.fieldMapping.findMany({
    where: { installationId, isActive: true },
    orderBy: { createdAt: 'asc' },
  });
}

// SyncLog helpers 

export async function writeSyncLog(data: {
  installationId: string;
  eventType: string;
  source: string;
  direction: string;
  wixContactId?: string;
  hubspotContactId?: string;
  status: string;
  message?: string;
  syncId?: string;
}) {
  return prisma.syncLog.create({ data });
}

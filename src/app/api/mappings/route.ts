/**
 * GET  /api/mappings?siteId=xxx          — list mappings
 * POST /api/mappings                     — create mapping
 * PUT  /api/mappings                     — update mapping
 * DELETE /api/mappings?id=xxx            — delete mapping
 */
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { z } from 'zod';
import { log } from '@/lib/logger';

const MappingSchema = z.object({
  siteId:         z.string(),
  wixField:       z.string().min(1),
  hubspotProperty:z.string().min(1),
  syncDirection:  z.enum(['wix_to_hubspot', 'hubspot_to_wix', 'bidirectional']),
  transform:      z.enum(['trim', 'lowercase', 'uppercase']).nullable().optional(),
});

async function getInstallationId(siteId: string): Promise<string | null> {
  const inst = await prisma.installation.findUnique({ where: { wixSiteId: siteId }, select: { id: true } });
  return inst?.id ?? null;
}

export async function GET(req: NextRequest) {
  const siteId = req.nextUrl.searchParams.get('siteId') ?? 'demo-site';
  const installationId = await getInstallationId(siteId);
  if (!installationId) return NextResponse.json({ mappings: [] });

  const mappings = await prisma.fieldMapping.findMany({
    where: { installationId },
    orderBy: { createdAt: 'asc' },
  });
  return NextResponse.json({ mappings });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = MappingSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const { siteId, ...data } = parsed.data;
  const installationId = await getInstallationId(siteId);
  if (!installationId) return NextResponse.json({ error: 'Installation not found' }, { status: 404 });

  // Validate: no duplicate HubSpot property in same direction
  const conflict = await prisma.fieldMapping.findFirst({
    where: {
      installationId,
      hubspotProperty: data.hubspotProperty,
      syncDirection: { in: [data.syncDirection, 'bidirectional'] },
      id: { not: undefined },
    },
  });
  if (conflict) {
    return NextResponse.json({ error: `HubSpot property "${data.hubspotProperty}" is already mapped in this direction` }, { status: 409 });
  }

  try {
    const mapping = await prisma.fieldMapping.create({
      data: { installationId, ...data, transform: data.transform ?? null },
    });
    log.info('Field mapping created', { installationId, wixField: data.wixField, hubspotProperty: data.hubspotProperty });
    return NextResponse.json({ mapping }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Duplicate mapping' }, { status: 409 });
  }
}

export async function PUT(req: NextRequest) {
  const body = await req.json();
  const { id, ...data } = body;
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });

  const mapping = await prisma.fieldMapping.update({
    where: { id },
    data: {
      wixField:        data.wixField,
      hubspotProperty: data.hubspotProperty,
      syncDirection:   data.syncDirection,
      transform:       data.transform ?? null,
      isActive:        data.isActive,
    },
  });
  return NextResponse.json({ mapping });
}

export async function DELETE(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });
  await prisma.fieldMapping.delete({ where: { id } });
  return NextResponse.json({ success: true });
}

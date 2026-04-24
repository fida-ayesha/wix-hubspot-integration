/**
 * GET /api/contacts?siteId=xxx
 * Returns the list of mapped contacts (for dashboard display).
 */
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

export async function GET(req: NextRequest) {
  const siteId = req.nextUrl.searchParams.get('siteId') ?? 'demo-site';

  const installation = await prisma.installation.findUnique({
    where: { wixSiteId: siteId },
    select: { id: true },
  });
  if (!installation) return NextResponse.json({ contacts: [] });

  const contacts = await prisma.contactMapping.findMany({
    where: { installationId: installation.id },
    orderBy: { lastSyncedAt: 'desc' },
    take: 50,
  });

  return NextResponse.json({ contacts });
}

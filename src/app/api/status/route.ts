/**
 * GET /api/status?siteId=xxx
 * Returns connection status and sync stats for the dashboard.
 */
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

export async function GET(req: NextRequest) {
  const siteId = req.nextUrl.searchParams.get('siteId') ?? 'demo-site';

  const installation = await prisma.installation.findUnique({
    where: { wixSiteId: siteId },
    select: {
      id: true,
      wixSiteId: true,
      hubspotPortalId: true,
      isHubspotConnected: true,
      hubspotTokenExpiry: true,
      wixAccessToken: true,
    },
  });

  // Private App token counts as connected even without OAuth
  const hasPrivateToken = !!process.env.HUBSPOT_PRIVATE_APP_TOKEN;

  if (!installation) {
    return NextResponse.json({
      siteId,
      isHubspotConnected: hasPrivateToken,
      isWixConnected: false,
      usingPrivateToken: hasPrivateToken,
      syncStats: { total: 0, success: 0, error: 0, skipped: 0 },
    });
  }

  const [contactCount, recentLogs, syncStats] = await Promise.all([
    prisma.contactMapping.count({ where: { installationId: installation.id } }),
    prisma.syncLog.findMany({
      where: { installationId: installation.id },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: { id: true, eventType: true, source: true, direction: true, status: true, message: true, wixContactId: true, hubspotContactId: true, createdAt: true },
    }),
    prisma.syncLog.groupBy({
      by: ['status'],
      where: { installationId: installation.id },
      _count: { status: true },
    }),
  ]);

  const stats = { total: 0, success: 0, error: 0, skipped: 0 };
  for (const row of syncStats) {
    const count = row._count.status;
    stats.total += count;
    if (row.status === 'success') stats.success = count;
    else if (row.status === 'error')   stats.error   = count;
    else if (row.status === 'skipped') stats.skipped = count;
  }

  return NextResponse.json({
    siteId,
    installationId: installation.id,
    isHubspotConnected: installation.isHubspotConnected || hasPrivateToken,
    isWixConnected: !!installation.wixAccessToken,
    usingPrivateToken: hasPrivateToken,
    hubspotPortalId: installation.hubspotPortalId,
    tokenExpiry: installation.hubspotTokenExpiry,
    mappedContacts: contactCount,
    syncStats: stats,
    recentLogs,
  });
}

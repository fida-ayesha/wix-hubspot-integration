/**
 * POST /api/auth/hubspot/disconnect
 * Revokes HubSpot tokens and marks the installation as disconnected.
 */
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { log } from '@/lib/logger';

export async function POST(req: NextRequest) {
  const { siteId } = await req.json();
  if (!siteId) return NextResponse.json({ error: 'siteId required' }, { status: 400 });

  const installation = await prisma.installation.findUnique({ where: { wixSiteId: siteId } });
  if (!installation) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  await prisma.installation.update({
    where: { id: installation.id },
    data: {
      hubspotAccessToken:  null,
      hubspotRefreshToken: null,
      hubspotTokenExpiry:  null,
      hubspotPortalId:     null,
      hubspotHubId:        null,
      isHubspotConnected:  false,
    },
  });

  log.info('HubSpot disconnected', { siteId });
  return NextResponse.json({ success: true });
}

/**
 * GET /api/auth/hubspot
 * Initiates HubSpot OAuth flow.
 * Query params: siteId (the Wix site identifier)
 */
import { NextRequest, NextResponse } from 'next/server';
import { getAuthorizationUrl } from '@/lib/hubspot';
import { getOrCreateInstallation } from '@/lib/db';
import { log } from '@/lib/logger';

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const siteId = searchParams.get('siteId') ?? 'demo-site';

  await getOrCreateInstallation(siteId);

  // State encodes the siteId so we can retrieve the installation in the callback
  const state = Buffer.from(JSON.stringify({ siteId, ts: Date.now() })).toString('base64url');
  const authUrl = getAuthorizationUrl(state);

  log.info('Initiating HubSpot OAuth', { siteId });
  return NextResponse.redirect(authUrl);
}

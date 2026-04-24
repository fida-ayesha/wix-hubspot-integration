/**
 * GET /api/auth/wix?siteId=xxx
 * Initiates Wix OAuth flow (self-hosted app installation).
 */
import { NextRequest, NextResponse } from 'next/server';
import { getWixAuthUrl } from '@/lib/wix';
import { getOrCreateInstallation } from '@/lib/db';

export async function GET(req: NextRequest) {
  const siteId = req.nextUrl.searchParams.get('siteId') ?? 'demo-site';
  await getOrCreateInstallation(siteId);

  const state  = Buffer.from(JSON.stringify({ siteId, ts: Date.now() })).toString('base64url');
  const authUrl = getWixAuthUrl(state);
  return NextResponse.redirect(authUrl);
}

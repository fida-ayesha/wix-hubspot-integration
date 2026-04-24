/**
 * GET /api/auth/hubspot/callback
 * Handles HubSpot OAuth redirect, stores encrypted tokens.
 */
import { NextRequest, NextResponse } from 'next/server';
import { exchangeCodeForTokens, ensureWixProperties, getHubspotClient } from '@/lib/hubspot';
import { encrypt } from '@/lib/encryption';
import { prisma, getOrCreateInstallation } from '@/lib/db';
import { log } from '@/lib/logger';

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const code  = searchParams.get('code');
  const state = searchParams.get('state');
  const error = searchParams.get('error');

  if (error) {
    log.warn('HubSpot OAuth denied by user', { error });
    return NextResponse.redirect(`${process.env.NEXT_PUBLIC_APP_URL}/dashboard?error=hubspot_denied`);
  }

  if (!code || !state) {
    return NextResponse.redirect(`${process.env.NEXT_PUBLIC_APP_URL}/dashboard?error=missing_params`);
  }

  try {
    const { siteId } = JSON.parse(Buffer.from(state, 'base64url').toString('utf8'));
    const installation = await getOrCreateInstallation(siteId);

    const tokens = await exchangeCodeForTokens(code);
    const expiry = new Date(Date.now() + tokens.expires_in * 1000);

    // Get portal info to store hubId
    const { default: axios } = await import('axios');
    const tokenInfo = await axios.get('https://api.hubapi.com/oauth/v1/access-tokens/' + tokens.access_token);
    const portalId  = String(tokenInfo.data.hub_id ?? tokenInfo.data.portal_id ?? '');

    await prisma.installation.update({
      where: { id: installation.id },
      data: {
        hubspotAccessToken:  encrypt(tokens.access_token),
        hubspotRefreshToken: encrypt(tokens.refresh_token),
        hubspotTokenExpiry:  expiry,
        hubspotPortalId:     portalId,
        hubspotHubId:        portalId,
        isHubspotConnected:  true,
      },
    });

    // Ensure our custom properties exist in this HubSpot portal
    const client = await getHubspotClient(installation.id);
    await ensureWixProperties(client);

    log.info('HubSpot connected', { siteId, portalId });
    return NextResponse.redirect(`${process.env.NEXT_PUBLIC_APP_URL}/dashboard?siteId=${siteId}&connected=hubspot`);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    log.error('HubSpot OAuth callback error', { err: msg });
    return NextResponse.redirect(`${process.env.NEXT_PUBLIC_APP_URL}/dashboard?error=oauth_failed`);
  }
}

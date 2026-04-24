/**
 * GET /api/auth/wix/callback
 * Wix OAuth redirect handler. Stores Wix access + refresh tokens.
 */
import { NextRequest, NextResponse } from 'next/server';
import { exchangeWixCode } from '@/lib/wix';
import { encrypt } from '@/lib/encryption';
import { prisma, getOrCreateInstallation } from '@/lib/db';
import { log } from '@/lib/logger';

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const code        = searchParams.get('code');
  const state       = searchParams.get('state');
  const instanceId  = searchParams.get('instanceId') ?? '';
  const error       = searchParams.get('error');

  if (error) {
    return NextResponse.redirect(`${process.env.NEXT_PUBLIC_APP_URL}/dashboard?error=wix_denied`);
  }

  if (!code || !state) {
    return NextResponse.redirect(`${process.env.NEXT_PUBLIC_APP_URL}/dashboard?error=missing_params`);
  }

  try {
    const { siteId } = JSON.parse(Buffer.from(state, 'base64url').toString('utf8'));
    const installation = await getOrCreateInstallation(siteId);

    const tokens = await exchangeWixCode(code);
    const expiry = new Date(Date.now() + tokens.expires_in * 1000);

    await prisma.installation.update({
      where: { id: installation.id },
      data: {
        wixInstanceId:  instanceId,
        wixAccessToken: encrypt(tokens.access_token),
        wixRefreshToken:encrypt(tokens.refresh_token),
        wixTokenExpiry: expiry,
      },
    });

    log.info('Wix connected', { siteId, instanceId });
    return NextResponse.redirect(`${process.env.NEXT_PUBLIC_APP_URL}/dashboard?siteId=${siteId}&connected=wix`);
  } catch (err: unknown) {
    log.error('Wix OAuth callback error', { err: err instanceof Error ? err.message : String(err) });
    return NextResponse.redirect(`${process.env.NEXT_PUBLIC_APP_URL}/dashboard?error=wix_oauth_failed`);
  }
}

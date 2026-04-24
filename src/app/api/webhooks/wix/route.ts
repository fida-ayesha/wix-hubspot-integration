/**
 * POST /api/webhooks/wix
 * Receives Wix contact create/update events.
 *
 * Wix signs webhooks with HMAC-SHA256 using WIX_WEBHOOK_SECRET.
 * Payload structure: https://dev.wix.com/docs/build-apps/build-your-app/webhooks
 */
import { NextRequest, NextResponse } from 'next/server';
import { createHmac } from 'crypto';
import { syncWixContactToHubspot } from '@/lib/sync';
import { prisma } from '@/lib/db';
import { log } from '@/lib/logger';

function verifyWixSignature(body: string, signature: string): boolean {
  const secret = process.env.WIX_WEBHOOK_SECRET;
  if (!secret) return true; // Skip in dev if not configured
  const expected = createHmac('sha256', secret).update(body).digest('hex');
  return signature === expected;
}

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const signature = req.headers.get('x-wix-signature') ?? '';

  if (!verifyWixSignature(rawBody, signature)) {
    log.warn('Wix webhook: invalid signature');
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const event = payload as {
    entityId?: string;       // contactId
    data?: string;           // base64-encoded contact data
    instanceId?: string;     // Wix site instance
    eventType?: string;
  };

  const eventType = event.eventType ?? 'wixcom.contacts.v4.contact_created';
  log.info('Wix webhook received', { eventType, entityId: event.entityId });

  // Find installation by instanceId / siteId
  const installation = await prisma.installation.findFirst({
    where: { wixInstanceId: event.instanceId ?? '' },
  });

  if (!installation) {
    log.warn('Wix webhook: no installation found for instanceId', { instanceId: event.instanceId });
    // Return 200 so Wix stops retrying — we just don't know this site yet
    return NextResponse.json({ received: true });
  }

  if (!installation.isHubspotConnected) {
    return NextResponse.json({ received: true, skipped: 'HubSpot not connected' });
  }

  // Decode contact data from the event
  let contactData: Record<string, unknown> = {};
  if (event.data) {
    try {
      contactData = JSON.parse(Buffer.from(event.data, 'base64').toString('utf8'));
    } catch {
      log.warn('Could not parse Wix event data');
    }
  }

  // Build a WixContact object from the webhook payload
  const contact = {
    id: event.entityId ?? '',
    info: contactData as { name?: { first?: string; last?: string }; emails?: Array<{ email: string; primary?: boolean }>; phones?: Array<{ phone: string; primary?: boolean }> },
    revision: (contactData as { revision?: string }).revision ?? '1',
  };

  const result = await syncWixContactToHubspot(installation.id, contact);
  return NextResponse.json({ received: true, result });
}

/**
 * POST /api/webhooks/hubspot
 * Receives HubSpot contact property change events.
 *
 * HubSpot signs with X-HubSpot-Signature-v3 (HMAC-SHA256 of
 * clientSecret + httpMethod + url + requestBody + timestamp).
 *
 * Docs: https://developers.hubspot.com/docs/api/webhooks
 */
import { NextRequest, NextResponse } from 'next/server';
import { createHmac } from 'crypto';
import { syncHubspotContactToWix } from '@/lib/sync';
import { getHubspotClient, getContact } from '@/lib/hubspot';
import { prisma } from '@/lib/db';
import { log } from '@/lib/logger';

function verifyHubspotSignature(
  rawBody: string,
  signature: string | null,
  timestamp: string | null,
  method: string,
  url: string
): boolean {
  const secret = process.env.HUBSPOT_CLIENT_SECRET;
  if (!secret || !signature || !timestamp) return true; // Dev: skip if not configured

  const sourceString = secret + method.toUpperCase() + url + rawBody + timestamp;
  const expected = createHmac('sha256', secret).update(sourceString).digest('base64');
  return expected === signature;
}

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const signature = req.headers.get('x-hubspot-signature-v3');
  const timestamp  = req.headers.get('x-hubspot-request-timestamp');
  const fullUrl    = req.url;

  if (!verifyHubspotSignature(rawBody, signature, timestamp, 'POST', fullUrl)) {
    log.warn('HubSpot webhook: invalid signature');
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
  }

  let events: unknown[];
  try {
    events = JSON.parse(rawBody);
    if (!Array.isArray(events)) events = [events];
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  log.info('HubSpot webhook received', { count: events.length });

  for (const raw of events) {
    const event = raw as {
      subscriptionType?: string;
      objectId?: number;
      portalId?: number;
      propertyName?: string;
      propertyValue?: string;
      changeSource?: string;
    };

    if (!event.objectId) continue;

    const hubspotContactId = String(event.objectId);
    const portalId         = String(event.portalId ?? '');

    // Find installation by HubSpot portal ID
    const installation = await prisma.installation.findFirst({
      where: { hubspotPortalId: portalId, isHubspotConnected: true },
    });

    if (!installation) {
      log.warn('HubSpot webhook: no installation for portal', { portalId });
      continue;
    }

    // Fetch full contact properties for mapping
    try {
      const hsClient  = await getHubspotClient(installation.id);
      const hsContact = await getContact(hsClient, hubspotContactId);
      const props     = hsContact.properties as Record<string, string | null>;

      await syncHubspotContactToWix(installation.id, hubspotContactId, props);
    } catch (err: unknown) {
      log.error('HubSpot webhook processing error', { hubspotContactId, err: err instanceof Error ? err.message : String(err) });
    }
  }

  return NextResponse.json({ received: true });
}

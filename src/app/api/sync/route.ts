/**
 * POST /api/sync
 * Manually triggers a sync for a specific contact (useful for testing).
 *
 * Body: { siteId, direction: 'wix_to_hubspot' | 'hubspot_to_wix', contactData }
 */
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { syncWixContactToHubspot, syncHubspotContactToWix } from '@/lib/sync';
import { getHubspotClient, getContact } from '@/lib/hubspot';
import { prisma } from '@/lib/db';
import { log } from '@/lib/logger';

const SyncSchema = z.object({
  siteId:     z.string(),
  direction:  z.enum(['wix_to_hubspot', 'hubspot_to_wix']),
  // For wix_to_hubspot
  wixContact: z.object({
    id:        z.string(),
    email:     z.string().email(),
    firstName: z.string().optional(),
    lastName:  z.string().optional(),
    phone:     z.string().optional(),
  }).optional(),
  // For hubspot_to_wix
  hubspotContactId: z.string().optional(),
});

function verifyApiKey(req: NextRequest): boolean {
  const secret = process.env.API_SECRET;
  if (!secret) return true;
  const header = req.headers.get('x-api-key') ?? req.headers.get('authorization')?.replace('Bearer ', '');
  return header === secret;
}

export async function POST(req: NextRequest) {
  if (!verifyApiKey(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await req.json();
  const parsed = SyncSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const { siteId, direction, wixContact, hubspotContactId } = parsed.data;

  const installation = await prisma.installation.upsert({
    where: { wixSiteId: siteId },
    update: {},
    create: { wixSiteId: siteId },
  });
  if (!installation) return NextResponse.json({ error: 'Installation not found' }, { status: 404 });

  log.info('Manual sync triggered', { siteId, direction });

  if (direction === 'wix_to_hubspot') {
    if (!wixContact) return NextResponse.json({ error: 'wixContact required' }, { status: 400 });

    const contact = {
      id: wixContact.id,
      info: {
        name: { first: wixContact.firstName, last: wixContact.lastName },
        emails: [{ email: wixContact.email, primary: true }],
        phones: wixContact.phone ? [{ phone: wixContact.phone, primary: true }] : [],
      },
    };
    const result = await syncWixContactToHubspot(installation.id, contact);
    return NextResponse.json(result);
  }

  if (direction === 'hubspot_to_wix') {
    if (!hubspotContactId) return NextResponse.json({ error: 'hubspotContactId required' }, { status: 400 });
    if (!installation.isHubspotConnected) return NextResponse.json({ error: 'HubSpot not connected' }, { status: 400 });

    const hsClient  = await getHubspotClient(installation.id);
    const hsContact = await getContact(hsClient, hubspotContactId);
    const result    = await syncHubspotContactToWix(installation.id, hubspotContactId, hsContact.properties as Record<string, string | null>);
    return NextResponse.json(result);
  }

  return NextResponse.json({ error: 'Invalid direction' }, { status: 400 });
}

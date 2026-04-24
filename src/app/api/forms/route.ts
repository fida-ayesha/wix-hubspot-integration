/**
 * POST /api/forms
 * Receives Wix form submissions and forwards them to HubSpot with
 * UTM attribution. This is the "Wix forms → HubSpot" integration point.
 *
 * Called directly from Wix site JavaScript or a Wix Automation trigger.
 */
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { syncFormSubmissionToHubspot } from '@/lib/sync';
import { prisma } from '@/lib/db';
import { log } from '@/lib/logger';

const FormSubmissionSchema = z.object({
  siteId:      z.string(),
  email:       z.string().email(),
  firstName:   z.string().optional(),
  lastName:    z.string().optional(),
  phone:       z.string().optional(),
  customFields:z.record(z.string()).optional(),
  attribution: z.object({
    utm_source:   z.string().optional(),
    utm_medium:   z.string().optional(),
    utm_campaign: z.string().optional(),
    utm_term:     z.string().optional(),
    utm_content:  z.string().optional(),
    pageUrl:      z.string().optional(),
    referrer:     z.string().optional(),
  }).optional(),
});

function verifyApiKey(req: NextRequest): boolean {
  const secret = process.env.API_SECRET;
  if (!secret) return true; // open in dev if not configured
  const header = req.headers.get('x-api-key') ?? req.headers.get('authorization')?.replace('Bearer ', '');
  return header === secret;
}

export async function POST(req: NextRequest) {
  if (!verifyApiKey(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const parsed = FormSubmissionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { siteId, ...formData } = parsed.data;

  const installation = await prisma.installation.upsert({
    where: { wixSiteId: siteId },
    update: {},
    create: { wixSiteId: siteId },
    select: { id: true, isHubspotConnected: true },
  });

  const hasPrivateToken = !!process.env.HUBSPOT_PRIVATE_APP_TOKEN;
  if (!installation.isHubspotConnected && !hasPrivateToken) {
    return NextResponse.json({ error: 'HubSpot is not connected for this site' }, { status: 400 });
  }

  log.info('Form submission received', { siteId, email: '***' });
  const result = await syncFormSubmissionToHubspot(installation.id, formData);

  if (result.status === 'error') {
    return NextResponse.json({ error: result.message }, { status: 500 });
  }

  return NextResponse.json({ success: true, hubspotContactId: result.hubspotContactId });
}

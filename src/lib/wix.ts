/**
 * Wix REST API client.
 * Authenticates using stored Wix OAuth tokens (or API key for demo).
 * Docs: https://dev.wix.com/docs/rest
 */
import axios, { AxiosInstance } from 'axios';
import { log } from './logger';

const WIX_BASE = 'https://www.wixapis.com';

export interface WixContact {
  id: string;
  info: {
    name?: { first?: string; last?: string };
    emails?: Array<{ email: string; primary?: boolean }>;
    phones?: Array<{ phone: string; primary?: boolean }>;
    extendedFields?: { items?: Record<string, unknown> };
  };
  revision?: string;
  lastActivity?: { activityDate?: string };
}

export function getWixClient(accessToken: string): AxiosInstance {
  return axios.create({
    baseURL: WIX_BASE,
    headers: {
      Authorization: accessToken, // Wix uses the raw token here (Bearer added by Wix SDK)
      'wix-site-id': '',          // Set per-request
      'Content-Type': 'application/json',
    },
  });
}

export async function getWixContactById(accessToken: string, siteId: string, contactId: string): Promise<WixContact> {
  const client = getWixClient(accessToken);
  const res = await client.get(`/contacts/v4/contacts/${contactId}`, {
    headers: { 'wix-site-id': siteId },
  });
  return res.data.contact;
}

export async function searchWixContactByEmail(accessToken: string, siteId: string, email: string): Promise<WixContact | null> {
  const client = getWixClient(accessToken);
  try {
    const res = await client.post(
      '/contacts/v4/contacts/query',
      { filter: { 'info.emails.email': { $eq: email } }, fieldsets: ['FULL'], paging: { limit: 1 } },
      { headers: { 'wix-site-id': siteId } }
    );
    return res.data.contacts?.[0] ?? null;
  } catch {
    return null;
  }
}

export async function createWixContact(
  accessToken: string,
  siteId: string,
  data: { firstName?: string; lastName?: string; email: string; phone?: string; externalId?: string }
): Promise<WixContact> {
  const client = getWixClient(accessToken);
  const res = await client.post(
    '/contacts/v4/contacts',
    {
      info: {
        name: { first: data.firstName, last: data.lastName },
        emails: [{ email: data.email, primary: true, tag: 'UNTAGGED' }],
        ...(data.phone ? { phones: [{ phone: data.phone, primary: true, tag: 'UNTAGGED' }] } : {}),
        extendedFields: data.externalId ? { items: { 'custom.hubspot_contact_id': data.externalId } } : undefined,
      },
    },
    { headers: { 'wix-site-id': siteId } }
  );
  return res.data.contact;
}

export async function updateWixContact(
  accessToken: string,
  siteId: string,
  contactId: string,
  revision: string,
  data: { firstName?: string; lastName?: string; email?: string; phone?: string }
): Promise<WixContact> {
  const client = getWixClient(accessToken);
  const res = await client.patch(
    `/contacts/v4/contacts/${contactId}`,
    {
      revision,
      info: {
        name: { first: data.firstName, last: data.lastName },
        ...(data.email ? { emails: [{ email: data.email, primary: true, tag: 'UNTAGGED' }] } : {}),
        ...(data.phone ? { phones: [{ phone: data.phone, primary: true, tag: 'UNTAGGED' }] } : {}),
      },
    },
    { headers: { 'wix-site-id': siteId } }
  );
  return res.data.contact;
}

// Wix OAuth helpers 

export function getWixAuthUrl(state: string): string {
  const params = new URLSearchParams({
    appId: process.env.NEXT_PUBLIC_WIX_APP_ID!,
    redirectUrl: `${process.env.NEXT_PUBLIC_APP_URL}/api/auth/wix/callback`,
    state,
  });
  return `https://www.wix.com/installer/install?${params}`;
}

export async function exchangeWixCode(code: string): Promise<{ access_token: string; refresh_token: string; expires_in: number }> {
  const res = await axios.post('https://www.wixapis.com/oauth/access', {
    grant_type: 'authorization_code',
    client_id: process.env.NEXT_PUBLIC_WIX_APP_ID,
    client_secret: process.env.WIX_APP_SECRET,
    code,
  });
  return res.data;
}

export function extractWixContactFields(contact: WixContact): Record<string, string> {
  const emails = contact.info?.emails ?? [];
  const primary = emails.find((e) => e.primary) ?? emails[0];
  const phones = contact.info?.phones ?? [];
  const phone = phones.find((p) => p.primary) ?? phones[0];

  return {
    email: primary?.email ?? '',
    firstName: contact.info?.name?.first ?? '',
    lastName: contact.info?.name?.last ?? '',
    phone: phone?.phone ?? '',
  };
}

log.debug('Wix client module loaded');

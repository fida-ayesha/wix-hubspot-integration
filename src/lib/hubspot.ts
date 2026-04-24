/**
 * HubSpot API client.
 * All calls go through this module — tokens are never returned to callers
 * in raw form, and are always decrypted on-demand from the DB.
 */
import axios, { AxiosInstance } from 'axios';
import { decrypt, encrypt } from './encryption';
import { prisma } from './db';
import { log } from './logger';

const HS_BASE = 'https://api.hubapi.com';
const TOKEN_URL = 'https://api.hubapi.com/oauth/v1/token';

export const HUBSPOT_SCOPES = [
  'crm.objects.contacts.read',
  'crm.objects.contacts.write',
  'crm.schemas.contacts.read',
].join(' ');

// OAuth 

export function getAuthorizationUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: process.env.HUBSPOT_CLIENT_ID!,
    redirect_uri: process.env.HUBSPOT_REDIRECT_URI!,
    scope: HUBSPOT_SCOPES,
    state,
  });
  return `https://app.hubspot.com/oauth/authorize?${params}`;
}

export async function exchangeCodeForTokens(code: string) {
  const res = await axios.post(
    TOKEN_URL,
    new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: process.env.HUBSPOT_CLIENT_ID!,
      client_secret: process.env.HUBSPOT_CLIENT_SECRET!,
      redirect_uri: process.env.HUBSPOT_REDIRECT_URI!,
      code,
    }),
    { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
  );
  return res.data as { access_token: string; refresh_token: string; expires_in: number };
}

async function refreshAccessToken(installationId: string, encryptedRefresh: string): Promise<string> {
  const refreshToken = decrypt(encryptedRefresh);
  const res = await axios.post(
    TOKEN_URL,
    new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: process.env.HUBSPOT_CLIENT_ID!,
      client_secret: process.env.HUBSPOT_CLIENT_SECRET!,
      refresh_token: refreshToken,
    }),
    { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
  );
  const data = res.data as { access_token: string; refresh_token: string; expires_in: number };
  const expiry = new Date(Date.now() + data.expires_in * 1000);

  await prisma.installation.update({
    where: { id: installationId },
    data: {
      hubspotAccessToken: encrypt(data.access_token),
      hubspotRefreshToken: encrypt(data.refresh_token),
      hubspotTokenExpiry: expiry,
    },
  });
  log.info('HubSpot token refreshed', { installationId });
  return data.access_token;
}

// Authenticated client factory 

export async function getHubspotClient(installationId: string): Promise<AxiosInstance> {
  // Private App token takes priority — simplest for local testing
  const privateToken = process.env.HUBSPOT_PRIVATE_APP_TOKEN;
  if (privateToken) {
    return axios.create({
      baseURL: HS_BASE,
      headers: { Authorization: `Bearer ${privateToken}`, 'Content-Type': 'application/json' },
    });
  }

  const inst = await prisma.installation.findUnique({ where: { id: installationId } });
  if (!inst?.hubspotAccessToken) throw new Error('HubSpot not connected');

  let token: string;
  if (!inst.hubspotTokenExpiry || inst.hubspotTokenExpiry < new Date()) {
    token = await refreshAccessToken(installationId, inst.hubspotRefreshToken!);
  } else {
    token = decrypt(inst.hubspotAccessToken);
  }

  return axios.create({
    baseURL: HS_BASE,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  });
}

// Contacts API 

export interface HubSpotContact {
  id: string;
  properties: Record<string, string | null>;
  updatedAt?: string;
}

export async function searchContactByEmail(client: AxiosInstance, email: string): Promise<HubSpotContact | null> {
  const res = await client.post('/crm/v3/objects/contacts/search', {
    filterGroups: [{ filters: [{ propertyName: 'email', operator: 'EQ', value: email }] }],
    properties: ['email', 'firstname', 'lastname', 'phone', 'hs_object_id', 'lastmodifieddate', 'wix_sync_id', 'wix_contact_id'],
    limit: 1,
  });
  return res.data.results?.[0] ?? null;
}

export async function getContact(client: AxiosInstance, contactId: string): Promise<HubSpotContact> {
  const res = await client.get(`/crm/v3/objects/contacts/${contactId}`, {
    params: { properties: 'email,firstname,lastname,phone,lastmodifieddate,wix_sync_id,wix_contact_id' },
  });
  return res.data;
}

export async function createContact(
  client: AxiosInstance,
  properties: Record<string, string>
): Promise<HubSpotContact> {
  const res = await client.post('/crm/v3/objects/contacts', { properties });
  return res.data;
}

export async function updateContact(
  client: AxiosInstance,
  contactId: string,
  properties: Record<string, string>
): Promise<HubSpotContact> {
  const res = await client.patch(`/crm/v3/objects/contacts/${contactId}`, { properties });
  return res.data;
}

export async function getContactProperties(client: AxiosInstance): Promise<Array<{ name: string; label: string; type: string }>> {
  const res = await client.get('/crm/v3/properties/contacts');
  return res.data.results ?? [];
}

// Custom properties (ensure wix_sync_id and wix_contact_id exist) 

export async function ensureWixProperties(client: AxiosInstance) {
  const props = [
    { name: 'wix_sync_id', label: 'Wix Sync ID', type: 'string', fieldType: 'text', groupName: 'contactinformation' },
    { name: 'wix_contact_id', label: 'Wix Contact ID', type: 'string', fieldType: 'text', groupName: 'contactinformation' },
    { name: 'wix_site_id', label: 'Wix Site ID', type: 'string', fieldType: 'text', groupName: 'contactinformation' },
    // UTM attribution fields
    { name: 'utm_source', label: 'UTM Source', type: 'string', fieldType: 'text', groupName: 'contactinformation' },
    { name: 'utm_medium', label: 'UTM Medium', type: 'string', fieldType: 'text', groupName: 'contactinformation' },
    { name: 'utm_campaign', label: 'UTM Campaign', type: 'string', fieldType: 'text', groupName: 'contactinformation' },
    { name: 'utm_term', label: 'UTM Term', type: 'string', fieldType: 'text', groupName: 'contactinformation' },
    { name: 'utm_content', label: 'UTM Content', type: 'string', fieldType: 'text', groupName: 'contactinformation' },
    { name: 'form_page_url', label: 'Form Page URL', type: 'string', fieldType: 'text', groupName: 'contactinformation' },
    { name: 'form_referrer', label: 'Form Referrer', type: 'string', fieldType: 'text', groupName: 'contactinformation' },
    { name: 'form_submission_timestamp', label: 'Form Submission Timestamp', type: 'string', fieldType: 'text', groupName: 'contactinformation' },
  ];

  for (const prop of props) {
    try {
      await client.post('/crm/v3/properties/contacts', prop);
    } catch (err: unknown) {
      // 409 = already exists — safe to ignore
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status !== 409) log.warn('Could not create HubSpot property', { prop: prop.name, status });
    }
  }
}

// Webhook subscription 

export async function registerWebhookSubscription(client: AxiosInstance, appId: string, webhookUrl: string): Promise<string | null> {
  try {
    const res = await client.post(`/webhooks/v3/${appId}/subscriptions`, {
      eventType: 'contact.propertyChange',
      propertyName: 'email',
      active: true,
      targetUrl: webhookUrl,
    });
    return res.data.id?.toString() ?? null;
  } catch {
    // Webhooks API requires a developer account — gracefully degrade
    log.warn('HubSpot webhook registration skipped (may require app with webhook scope)');
    return null;
  }
}

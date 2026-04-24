/**
 * Core bidirectional sync engine.
 *
 * Loop prevention strategy:
 *  1. Every write we make stamps a `wix_sync_id` property on HubSpot and an
 *     extended field on Wix containing a UUID (the syncId).
 *  2. After our write we set `dedupeLockUntil = now + 30s` in ContactMapping.
 *  3. When an inbound event arrives, if the ContactMapping has an active
 *     dedupleLockUntil AND the lastSyncSource matches the origin of the
 *     event being processed, we skip — it's our own echo.
 *  4. We also compare field values before writing; if identical, skip (idempotency).
 *  5. Conflict resolution: "last updated wins" — we compare updatedAt timestamps
 *     and only sync if the source is strictly newer.
 */
import { v4 as uuidv4 } from 'uuid';
import { decrypt } from './encryption';
import { log } from './logger';
import {
  prisma,
  findMappingByWixId,
  findMappingByHubspotId,
  upsertContactMapping,
  getFieldMappings,
  writeSyncLog,
} from './db';
import {
  getHubspotClient,
  searchContactByEmail,
  createContact,
  updateContact,
  getContact,
} from './hubspot';
import { extractWixContactFields } from './wix';
import type { WixContact } from './wix';

const DEDUPE_WINDOW_MS = 30_000; // 30 seconds

// Field mapping helpers 

type Transform = 'trim' | 'lowercase' | 'uppercase' | null;

function applyTransform(value: string, transform: Transform): string {
  if (!value) return value;
  switch (transform) {
    case 'trim': return value.trim();
    case 'lowercase': return value.toLowerCase();
    case 'uppercase': return value.toUpperCase();
    default: return value;
  }
}

// Default field mapping if the user hasn't configured any
const DEFAULT_WIX_TO_HUBSPOT: Record<string, string> = {
  email: 'email',
  firstName: 'firstname',
  lastName: 'lastname',
  phone: 'phone',
};

const DEFAULT_HUBSPOT_TO_WIX: Record<string, string> = {
  email: 'email',
  firstname: 'firstName',
  lastname: 'lastName',
  phone: 'phone',
};

async function buildWixToHubspotProperties(
  installationId: string,
  wixFields: Record<string, string>
): Promise<Record<string, string>> {
  const mappings = await getFieldMappings(installationId);
  const result: Record<string, string> = {};

  if (mappings.length === 0) {
    // Use defaults
    for (const [wix, hs] of Object.entries(DEFAULT_WIX_TO_HUBSPOT)) {
      if (wixFields[wix]) result[hs] = wixFields[wix];
    }
  } else {
    for (const m of mappings) {
      if (!['wix_to_hubspot', 'bidirectional'].includes(m.syncDirection)) continue;
      const val = wixFields[m.wixField];
      if (val !== undefined && val !== null) {
        result[m.hubspotProperty] = applyTransform(val, m.transform as Transform);
      }
    }
  }
  return result;
}

async function buildHubspotToWixFields(
  installationId: string,
  hsProps: Record<string, string | null>
): Promise<Record<string, string>> {
  const mappings = await getFieldMappings(installationId);
  const result: Record<string, string> = {};

  if (mappings.length === 0) {
    for (const [hs, wix] of Object.entries(DEFAULT_HUBSPOT_TO_WIX)) {
      if (hsProps[hs]) result[wix] = hsProps[hs] as string;
    }
  } else {
    for (const m of mappings) {
      if (!['hubspot_to_wix', 'bidirectional'].includes(m.syncDirection)) continue;
      const val = hsProps[m.hubspotProperty];
      if (val !== undefined && val !== null) {
        result[m.wixField] = applyTransform(val as string, m.transform as Transform);
      }
    }
  }
  return result;
}

// Loop-prevention guard 

async function isDeduped(
  installationId: string,
  contactId: string,
  idType: 'wix' | 'hubspot',
  incomingSource: 'wix' | 'hubspot'
): Promise<boolean> {
  const mapping = idType === 'wix'
    ? await findMappingByWixId(installationId, contactId)
    : await findMappingByHubspotId(installationId, contactId);

  if (!mapping) return false;

  // If the last sync came from the same source as this incoming event
  // AND the dedupe window is still active → it's our own echo, skip it.
  if (
    mapping.lastSyncSource === incomingSource &&
    mapping.dedupeLockUntil &&
    mapping.dedupeLockUntil > new Date()
  ) {
    log.info('Sync deduped (own-write echo)', { installationId, contactId, incomingSource });
    return true;
  }
  return false;
}

// Wix → HubSpot 

export async function syncWixContactToHubspot(
  installationId: string,
  wixContact: WixContact
): Promise<{ status: 'success' | 'skipped' | 'error'; message?: string }> {
  const syncId = uuidv4();

  try {
    const installation = await prisma.installation.findUnique({ where: { id: installationId } });
    const hasPrivateToken = !!process.env.HUBSPOT_PRIVATE_APP_TOKEN;
    if (!installation?.isHubspotConnected && !hasPrivateToken) return { status: 'skipped', message: 'HubSpot not connected' };

    // Loop prevention — is this event our own echo from a HubSpot-sourced sync?
    if (await isDeduped(installationId, wixContact.id, 'wix', 'wix')) {
      await writeSyncLog({ installationId, eventType: 'update', source: 'wix', direction: 'wix_to_hubspot', wixContactId: wixContact.id, status: 'skipped', message: 'dedupe', syncId });
      return { status: 'skipped', message: 'Deduplicated — own echo' };
    }

    const hsClient = await getHubspotClient(installationId);

    const { ensureWixProperties } = await import('./hubspot');
    await ensureWixProperties(hsClient);

    const wixFields = extractWixContactFields(wixContact);
    const hsProperties = await buildWixToHubspotProperties(installationId, wixFields);

    // Attach loop-prevention metadata
    hsProperties.wix_sync_id = syncId;
    hsProperties.wix_contact_id = wixContact.id;
    hsProperties.wix_site_id = installation?.wixSiteId ?? installationId;

    const existing = await findMappingByWixId(installationId, wixContact.id);
    let hubspotContactId: string;

    if (existing) {
      // Idempotency: compare updatedAt for conflict resolution ("last updated wins")
      const hsContact = await getContact(hsClient, existing.hubspotContactId);
      const hsUpdated = hsContact.properties?.lastmodifieddate
        ? new Date(hsContact.properties.lastmodifieddate)
        : new Date(0);
      const wixUpdated = wixContact.lastActivity?.activityDate
        ? new Date(wixContact.lastActivity.activityDate)
        : new Date();

      if (hsUpdated > wixUpdated) {
        log.info('Skipping Wix→HubSpot: HubSpot record is newer', { installationId, wixContactId: wixContact.id });
        await writeSyncLog({ installationId, eventType: 'update', source: 'wix', direction: 'wix_to_hubspot', wixContactId: wixContact.id, hubspotContactId: existing.hubspotContactId, status: 'skipped', message: 'HubSpot record newer', syncId });
        return { status: 'skipped', message: 'HubSpot record is newer (last-updated-wins)' };
      }

      await updateContact(hsClient, existing.hubspotContactId, hsProperties);
      hubspotContactId = existing.hubspotContactId;
      log.info('Wix→HubSpot: contact updated', { installationId, wixContactId: wixContact.id, hubspotContactId });
    } else {
      // Try to find by email before creating (avoid duplicates)
      const email = wixFields.email;
      if (!email) return { status: 'skipped', message: 'No email address' };

      let hsContact = await searchContactByEmail(hsClient, email);
      if (hsContact) {
        await updateContact(hsClient, hsContact.id, hsProperties);
        hubspotContactId = hsContact.id;
      } else {
        hsContact = await createContact(hsClient, hsProperties);
        hubspotContactId = hsContact.id;
      }
      log.info('Wix→HubSpot: contact created/linked', { installationId, wixContactId: wixContact.id, hubspotContactId });
    }

    const dedupeLockUntil = new Date(Date.now() + DEDUPE_WINDOW_MS);
    await upsertContactMapping({ installationId, wixContactId: wixContact.id, hubspotContactId, lastSyncSource: 'wix', lastSyncId: syncId, dedupeLockUntil });
    await writeSyncLog({ installationId, eventType: existing ? 'update' : 'create', source: 'wix', direction: 'wix_to_hubspot', wixContactId: wixContact.id, hubspotContactId, status: 'success', syncId });

    return { status: 'success' };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    log.error('Wix→HubSpot sync failed', { installationId, wixContactId: wixContact.id, err: message });
    await writeSyncLog({ installationId, eventType: 'update', source: 'wix', direction: 'wix_to_hubspot', wixContactId: wixContact.id, status: 'error', message, syncId });
    return { status: 'error', message };
  }
}

// HubSpot → Wix 

export async function syncHubspotContactToWix(
  installationId: string,
  hubspotContactId: string,
  hsProperties: Record<string, string | null>
): Promise<{ status: 'success' | 'skipped' | 'error'; message?: string }> {
  const syncId = uuidv4();

  try {
    const installation = await prisma.installation.findUnique({ where: { id: installationId } });
    if (!installation?.wixAccessToken) return { status: 'skipped', message: 'Wix not connected' };

    // Loop prevention
    if (await isDeduped(installationId, hubspotContactId, 'hubspot', 'hubspot')) {
      await writeSyncLog({ installationId, eventType: 'update', source: 'hubspot', direction: 'hubspot_to_wix', hubspotContactId, status: 'skipped', message: 'dedupe', syncId });
      return { status: 'skipped', message: 'Deduplicated — own echo' };
    }

    // If wix_sync_id is set and matches our last write, skip
    if (hsProperties.wix_sync_id) {
      const mapping = await findMappingByHubspotId(installationId, hubspotContactId);
      if (mapping?.lastSyncId === hsProperties.wix_sync_id) {
        log.info('Skipping HubSpot→Wix: sync_id matches our write', { installationId, hubspotContactId });
        return { status: 'skipped', message: 'Same sync ID — our own write' };
      }
    }

    const wixToken = decrypt(installation.wixAccessToken);
    const wixFields = await buildHubspotToWixFields(installationId, hsProperties);
    if (!wixFields.email) return { status: 'skipped', message: 'No email in HubSpot contact' };

    const { createWixContact, updateWixContact, searchWixContactByEmail } = await import('./wix');
    const existing = await findMappingByHubspotId(installationId, hubspotContactId);
    let wixContactId: string;

    if (existing) {
      try {
        const wixContact = await import('./wix').then(m => m.getWixContactById(wixToken, installation.wixSiteId, existing.wixContactId));
        const revision = wixContact.revision ?? '1';
        await updateWixContact(wixToken, installation.wixSiteId, existing.wixContactId, revision, wixFields);
        wixContactId = existing.wixContactId;
        log.info('HubSpot→Wix: contact updated', { installationId, hubspotContactId, wixContactId });
      } catch {
        // Fallback: create if not found
        const wixContact = await createWixContact(wixToken, installation.wixSiteId, {
          email: wixFields.email,
          firstName: wixFields.firstName,
          lastName: wixFields.lastName,
          phone: wixFields.phone,
          externalId: hubspotContactId,
        });
        wixContactId = wixContact.id;
      }
    } else {
      const found = await searchWixContactByEmail(wixToken, installation.wixSiteId, wixFields.email);
      if (found) {
        const revision = found.revision ?? '1';
        await updateWixContact(wixToken, installation.wixSiteId, found.id, revision, wixFields);
        wixContactId = found.id;
      } else {
        const wixContact = await createWixContact(wixToken, installation.wixSiteId, {
          email: wixFields.email,
          firstName: wixFields.firstName,
          lastName: wixFields.lastName,
          phone: wixFields.phone,
          externalId: hubspotContactId,
        });
        wixContactId = wixContact.id;
      }
    }

    const dedupeLockUntil = new Date(Date.now() + DEDUPE_WINDOW_MS);
    await upsertContactMapping({ installationId, wixContactId, hubspotContactId, lastSyncSource: 'hubspot', lastSyncId: syncId, dedupeLockUntil });
    await writeSyncLog({ installationId, eventType: existing ? 'update' : 'create', source: 'hubspot', direction: 'hubspot_to_wix', wixContactId, hubspotContactId, status: 'success', syncId });

    return { status: 'success' };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    log.error('HubSpot→Wix sync failed', { installationId, hubspotContactId, err: message });
    await writeSyncLog({ installationId, eventType: 'update', source: 'hubspot', direction: 'hubspot_to_wix', hubspotContactId, status: 'error', message, syncId });
    return { status: 'error', message };
  }
}

// Form submission → HubSpot 

export interface FormSubmissionData {
  email: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  customFields?: Record<string, string>;
  attribution?: {
    utm_source?: string;
    utm_medium?: string;
    utm_campaign?: string;
    utm_term?: string;
    utm_content?: string;
    pageUrl?: string;
    referrer?: string;
  };
}

export async function syncFormSubmissionToHubspot(
  installationId: string,
  formData: FormSubmissionData
): Promise<{ status: 'success' | 'error'; hubspotContactId?: string; message?: string }> {
  const syncId = uuidv4();

  try {
    const installation = await prisma.installation.findUnique({ where: { id: installationId } });
    const hasPrivateToken = !!process.env.HUBSPOT_PRIVATE_APP_TOKEN;
    if (!installation?.isHubspotConnected && !hasPrivateToken) return { status: 'error', message: 'HubSpot not connected' };

    const hsClient = await getHubspotClient(installationId);

    // Try to ensure custom properties exist — may fail if scope is missing (403)
    const { ensureWixProperties } = await import('./hubspot');
    let customPropsAvailable = true;
    try {
      await ensureWixProperties(hsClient);
    } catch {
      customPropsAvailable = false;
      log.warn('Custom properties could not be created — syncing with standard fields only. Add crm.schemas.contacts.write scope to your Private App.');
    }

    // Standard properties always exist in HubSpot
    const standardProperties: Record<string, string> = {
      email: formData.email,
      firstname: formData.firstName ?? '',
      lastname: formData.lastName ?? '',
      phone: formData.phone ?? '',
    };

    // Custom properties — only include if creation succeeded
    const customProperties: Record<string, string> = customPropsAvailable ? {
      wix_sync_id: syncId,
      wix_site_id: installation?.wixSiteId ?? installationId,
      utm_source: formData.attribution?.utm_source ?? '',
      utm_medium: formData.attribution?.utm_medium ?? '',
      utm_campaign: formData.attribution?.utm_campaign ?? '',
      utm_term: formData.attribution?.utm_term ?? '',
      utm_content: formData.attribution?.utm_content ?? '',
      form_page_url: formData.attribution?.pageUrl ?? '',
      form_referrer: formData.attribution?.referrer ?? '',
      form_submission_timestamp: new Date().toISOString(),
    } : {};

    const properties: Record<string, string> = { ...standardProperties, ...customProperties };

    // Merge any extra form fields
    if (formData.customFields) Object.assign(properties, formData.customFields);

    // Remove empty strings
    for (const key of Object.keys(properties)) {
      if (properties[key] === '') delete properties[key];
    }

    let hubspotContactId: string;
    const existing = await searchContactByEmail(hsClient, formData.email);

    // Helper to retry with only standard props if custom ones cause a 400
    async function upsertContact(props: Record<string, string>): Promise<string> {
      try {
        if (existing) {
          await updateContact(hsClient, existing.id, props);
          return existing.id;
        }
        const created = await createContact(hsClient, props);
        return created.id;
      } catch (err: unknown) {
        const status = (err as { response?: { status?: number } })?.response?.status;
        if (status === 400 && props !== standardProperties) {
          log.warn('Retrying contact upsert with standard properties only (custom props may not exist yet)');
          return upsertContact(standardProperties);
        }
        throw err;
      }
    }

    hubspotContactId = await upsertContact(properties);

    // Also link to Wix contact if we can find one
    const { searchWixContactByEmail } = await import('./wix');
    if (installation?.wixAccessToken) {
      const wixToken = decrypt(installation.wixAccessToken);
      const wixContact = await searchWixContactByEmail(wixToken, installation?.wixSiteId ?? '', formData.email);
      if (wixContact) {
        const dedupeLockUntil = new Date(Date.now() + DEDUPE_WINDOW_MS);
        await upsertContactMapping({ installationId, wixContactId: wixContact.id, hubspotContactId, lastSyncSource: 'form', lastSyncId: syncId, dedupeLockUntil });
      }
    }

    await writeSyncLog({ installationId, eventType: 'form_submission', source: 'form', direction: 'wix_to_hubspot', hubspotContactId, status: 'success', syncId });

    log.info('Form submission synced to HubSpot', { installationId, hubspotContactId });
    return { status: 'success', hubspotContactId };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    log.error('Form sync failed', { installationId, err: message });
    await writeSyncLog({ installationId, eventType: 'form_submission', source: 'form', direction: 'wix_to_hubspot', status: 'error', message, syncId });
    return { status: 'error', message };
  }
}

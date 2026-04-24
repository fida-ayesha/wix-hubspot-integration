# Wix ↔ HubSpot Integration

A self-hosted Wix app that lets site owners connect HubSpot, sync contacts bidirectionally, capture form leads with UTM attribution, and configure field mappings — all through a clean dashboard UI.

---

## Table of Contents

1. [Quick Start & Testing Guide](#quick-start--testing-guide)
2. [A) API Plan](#a-api-plan--what-apis-are-used-per-feature)
3. [B) Architecture](#b-architecture)
4. [Project Structure](#project-structure)
5. [UTM Attribution Fields](#utm-attribution-fields-in-hubspot)
6. [Tech Stack](#tech-stack)

---

## Quick Start & Testing Guide

> Follow these steps in order. The only thing you need is a free HubSpot account.

---

### Step 1 — Create a HubSpot Account (if you don't have one)

1. Go to **https://app.hubspot.com**
2. Sign up for free — no credit card needed
3. Log in and complete the basic setup

---

### Step 2 — Create a HubSpot Private App & Get Your Token

> A Private App gives you a simple access token. This is the easiest way to connect — no OAuth redirects needed.

1. Log in to **https://app.hubspot.com**
2. Click the **Settings gear icon** in the top-right navigation bar
3. In the left sidebar, scroll down to **Integrations** → click **Private Apps**
4. Click **Create a private app**
5. Give it any name — e.g. `Wix Integration Test`
6. Click the **Scopes** tab and add these 3 scopes:
   - `crm.objects.contacts.read`
   - `crm.objects.contacts.write`
   - `crm.schemas.contacts.read`
7. Click **Create app** (top right) → click **Continue creating** on the popup
8. You will see a token starting with `pat-na1-...` — click **Copy** to copy it

> **Keep this token private — treat it like a password.**

---

### Step 3 — Clone & Install the Project

```bash
git clone https://github.com/<your-username>/wix-hubspot-integration
cd wix-hubspot-integration
npm install
```

---

### Step 4 — Configure the `.env` File

```bash
cp .env.example .env
```

Now open the `.env` file and **only change this one line** — paste your token from Step 2:

```env
HUBSPOT_PRIVATE_APP_TOKEN="pat-na1-paste-your-token-here"
```

**Leave everything else as-is.** The file should look like this when done:

```env
DATABASE_URL="file:./dev.db"
NEXT_PUBLIC_APP_URL="http://localhost:3000"
ENCRYPTION_KEY="wix-hubspot-dev-key-32chars-xxxx!!"
HUBSPOT_PRIVATE_APP_TOKEN="pat-na1-xxxx-your-real-token-here"
```

> The other variables in the file (`HUBSPOT_CLIENT_ID`, `WIX_APP_SECRET`, etc.) are only needed for a full OAuth production setup. **Ignore them for testing** — the Private App Token is all you need.

---

### Step 5 — Initialize the Database

```bash
npm run db:push
```

This creates a local SQLite database file. No external database needed — everything runs locally.

---

### Step 6 — Start the App

```bash
npm run dev
```

Open **http://localhost:3000/dashboard** in your browser.

You will see the dashboard with two cards — **HubSpot Connection** and **Wix Connection**.

The HubSpot card will show a green **Connected** badge with a **"Private App Token"** label. This confirms the token is working.

---

### Step 7 — Test Feature #2: Form Submission with UTM Attribution

This tests the Wix form → HubSpot lead capture flow (Feature #2).

#### Option A — Use the built-in Test UI (recommended)

1. Click the **Test / Demo** tab in the dashboard
2. Make sure the **Form Submission** sub-tab is selected
3. Change the email to something real so you can find it in HubSpot
4. The UTM fields are pre-filled with sample values — leave them or change them
5. Click **Submit Form → HubSpot**
6. You should see: `{ "success": true, "hubspotContactId": "..." }`

#### Option B — Use curl in the terminal

```bash
curl -X POST http://localhost:3000/api/forms \
  -H "Content-Type: application/json" \
  -d '{
    "siteId": "demo-site",
    "email": "jane@example.com",
    "firstName": "Jane",
    "lastName": "Doe",
    "phone": "+1 555-0100",
    "attribution": {
      "utm_source": "google",
      "utm_medium": "cpc",
      "utm_campaign": "spring-promo",
      "utm_term": "wix integration",
      "utm_content": "hero-button",
      "pageUrl": "https://mysite.wix.com/contact",
      "referrer": "https://google.com"
    }
  }'
```

#### Verify in HubSpot

1. Go to **https://app.hubspot.com** → **Contacts**
2. Search for the email you submitted
3. Open the contact → scroll down to **Contact Information**
4. You will see these fields populated:

| Field | Value |
|---|---|
| UTM Source | google |
| UTM Medium | cpc |
| UTM Campaign | spring-promo |
| UTM Term | wix integration |
| UTM Content | hero-button |
| Form Page URL | https://mysite.wix.com/contact |
| Form Referrer | https://google.com |

---

### Step 8 — Test Feature #1: Contact Sync (Wix → HubSpot)

#### Option A — Use the built-in Test UI

1. Click the **Test / Demo** tab → **Manual Contact Sync** sub-tab
2. Fill in a contact email (use a different one from Step 7)
3. Click **Sync Contact → HubSpot**
4. You should see: `{ "status": "success" }`
5. Go to HubSpot Contacts and verify the contact is there

#### Option B — Use curl

```bash
curl -X POST http://localhost:3000/api/sync \
  -H "Content-Type: application/json" \
  -d '{
    "siteId": "demo-site",
    "direction": "wix_to_hubspot",
    "wixContact": {
      "id": "wix-test-001",
      "email": "john@example.com",
      "firstName": "John",
      "lastName": "Smith",
      "phone": "+1 555-9876"
    }
  }'
```

---

### Step 9 — Test Loop Prevention (no infinite ping-pong)

> This proves the sync engine does not cause echo updates between Wix and HubSpot.

Run the **exact same sync command twice in a row**:

```bash
# First call — succeeds and syncs the contact
curl -X POST http://localhost:3000/api/sync \
  -H "Content-Type: application/json" \
  -d '{"siteId":"demo-site","direction":"wix_to_hubspot","wixContact":{"id":"wix-loop-test","email":"loop@example.com","firstName":"Loop","lastName":"Test"}}'

# Second call immediately after — skipped, not re-synced
curl -X POST http://localhost:3000/api/sync \
  -H "Content-Type: application/json" \
  -d '{"siteId":"demo-site","direction":"wix_to_hubspot","wixContact":{"id":"wix-loop-test","email":"loop@example.com","firstName":"Loop","lastName":"Test"}}'
```

**First call returns:**
```json
{ "status": "success" }
```

**Second call returns:**
```json
{ "status": "skipped", "message": "HubSpot record is newer (last-updated-wins)" }
```

This confirms no duplicate or echo updates are triggered. The 3-layer loop prevention is working correctly.

---

### Step 10 — Test the Field Mapping UI

1. Click the **Field Mapping** tab in the dashboard
2. In the **Add Mapping** form at the top:
   - Wix Field: `firstName`
   - HubSpot Property: `firstname`
   - Direction: `Bidirectional ↔`
   - Transform: `Trim`
3. Click **Save Mapping** — it appears in the table below
4. Click the toggle switch to enable/disable a mapping
5. Click **Remove** to delete a mapping
6. Try adding the **same HubSpot property twice** in the same direction — you will get a validation error:
   ```
   HubSpot property "firstname" is already mapped in this direction
   ```

---

### Step 11 — View Sync Logs

1. Click the **Sync Logs** tab
2. Every sync event is listed with: time, source (Wix / HubSpot / Form), direction, status (success / error / skipped), and contact IDs
3. Click **Refresh** to see the latest events

---

### Step 12 — Simulate a HubSpot → Wix Webhook

> This tests the reverse direction — HubSpot notifying our app of a contact change.

Replace `YOUR_PORTAL_ID` with the number shown in your HubSpot URL (e.g. `https://app.hubspot.com/contacts/12345678` — the number is your portal ID):

```bash
curl -X POST http://localhost:3000/api/webhooks/hubspot \
  -H "Content-Type: application/json" \
  -d '[{
    "subscriptionType": "contact.propertyChange",
    "objectId": 12345,
    "portalId": YOUR_PORTAL_ID,
    "propertyName": "firstname",
    "propertyValue": "UpdatedName"
  }]'
```

Check the **Sync Logs** tab — you will see the event logged with source `hubspot`.

---

### Troubleshooting

| Problem | Fix |
|---|---|
| Dashboard shows HubSpot as "Not connected" | Make sure `HUBSPOT_PRIVATE_APP_TOKEN` is added to `.env` and the server was restarted after |
| `"HubSpot is not connected for this site"` error | Add `HUBSPOT_PRIVATE_APP_TOKEN` to `.env` and run `npm run dev` again |
| `"401 Unauthorized"` from HubSpot API | Your token is wrong or expired — go to HubSpot → Settings → Private Apps and create a new one |
| `"Installation not found"` error | Visit `http://localhost:3000/dashboard` first — this creates the installation record automatically |
| Port 3000 already in use | Run `kill $(lsof -ti:3000)` in terminal, then `npm run dev` again |
| Database errors | Run `npm run db:push` to recreate the schema |
| Token starts with something other than `pat-` | Make sure you copied the token from the Private App page — it is the long string shown after you click **Create app**, not any other value on the page |

---

## A) API Plan — What APIs are used per feature

### Feature #1 — Bidirectional Contact Sync

| Direction | API Used | Why |
|---|---|---|
| Wix → HubSpot (inbound trigger) | **Wix Webhooks** (`contact.created`, `contact.updated`) | Push-based, real-time, no polling. Signature verified via HMAC-SHA256. |
| Wix → HubSpot (write) | **HubSpot CRM Contacts API v3** `POST /crm/v3/objects/contacts` and `PATCH /crm/v3/objects/contacts/{id}` | Create or update contacts with mapped properties. |
| HubSpot → Wix (inbound trigger) | **HubSpot Webhooks API** (`contact.propertyChange` subscriptions) | Real-time push from HubSpot on property changes. Verified with `X-HubSpot-Signature-v3`. |
| HubSpot → Wix (write) | **Wix Contacts REST API v4** `POST /contacts/v4/contacts` and `PATCH /contacts/v4/contacts/{id}` | Create or update Wix contacts from HubSpot data. |
| Property discovery | **HubSpot Properties API** `GET /crm/v3/properties/contacts` | Populate the field-mapping dropdown with real HubSpot property names. |
| Custom properties | **HubSpot Properties API** `POST /crm/v3/properties/contacts` | Creates `wix_sync_id`, `wix_contact_id`, and all UTM fields on first connect. |

### Feature #2 — Form & Lead Capture

| Step | API Used | Why |
|---|---|---|
| Form submission received | `POST /api/forms` (our own endpoint, called from Wix site JS or a Wix Automation) | Central entry point that validates and normalises data before pushing to HubSpot. |
| Contact created or updated | **HubSpot CRM Contacts API v3** — searches by email first, then creates or updates | Prevents duplicate contacts. Preserves existing HubSpot contact history. |
| UTM attribution | Written to 7 custom HubSpot properties (`utm_source`, `utm_medium`, `utm_campaign`, `utm_term`, `utm_content`, `form_page_url`, `form_referrer`) | Visible in HubSpot contact record under Contact Information. |

### Security

| Concern | Mechanism |
|---|---|
| HubSpot authentication | **Private App Token** (`pat-...`) for testing — set in `.env`, never sent to the browser. OAuth 2.0 used in production. |
| Token storage | AES-256 encrypted with `ENCRYPTION_KEY` env var before writing to SQLite |
| Token refresh | Automatic on every API call when `hubspotTokenExpiry < now` (OAuth mode) |
| Scopes | Least-privilege: `crm.objects.contacts.read`, `crm.objects.contacts.write`, `crm.schemas.contacts.read` only |
| Webhook auth | HMAC-SHA256 validation on both Wix (`X-Wix-Signature`) and HubSpot (`X-HubSpot-Signature-v3`) endpoints |
| Endpoint auth | `/api/forms` and `/api/sync` require `x-api-key` header matching `API_SECRET` env var |
| Safe logging | `logger.ts` strips all sensitive keys (tokens, secrets, PII) before emitting — tokens are never logged |

---

## B) Architecture

```
┌─────────────────────────────────┐     ┌──────────────────────────┐
│         Wix Site                │     │       HubSpot CRM        │
│                                 │     │                          │
│  Contacts  ──webhook──►         │     │  Contacts                │
│  Forms     ──POST /api/forms──► │     │  Properties              │
│                                 │     │  ──webhook──►            │
└─────────────────────────────────┘     └──────────────────────────┘
         │                                        │
         ▼                                        ▼
┌────────────────────────────────────────────────────────────┐
│                   Next.js App (Self-Hosted)                │
│                                                            │
│  /api/webhooks/wix       ← Wix contact events              │
│  /api/webhooks/hubspot   ← HubSpot property-change events  │
│  /api/forms              ← Wix form submissions            │
│  /api/auth/hubspot/**    ← OAuth flow (production)         │
│  /api/mappings           ← Field mapping CRUD              │
│  /api/sync               ← Manual / test sync              │
│  /api/status             ← Dashboard data                  │
│                                                            │
│  sync.ts        — Core engine with loop prevention         │
│  hubspot.ts     — HubSpot API client + token refresh       │
│  wix.ts         — Wix REST API client                      │
│  encryption.ts  — AES-256 token storage                    │
│  logger.ts      — PII/token-safe structured logging        │
│                                                            │
│  SQLite (Prisma) — Installation | ContactMapping           │
│                    FieldMapping | SyncLog                  │
└────────────────────────────────────────────────────────────┘
```

### Loop Prevention — How infinite sync is stopped

The sync engine uses 3 layered guards to prevent Wix and HubSpot from echoing updates back and forth forever:

1. **Sync-ID stamping** — before every write, a UUID (`syncId`) is generated and written to the destination record as `wix_sync_id`. When a webhook fires with that same ID, we recognise it as our own write and skip it.
2. **Dedupe window** — after any write, `ContactMapping.dedupeLockUntil` is set to `now + 30 seconds`. Any inbound event for that contact within the window is automatically dropped.
3. **Last-updated-wins** — the `updatedAt` timestamps from both sides are compared before writing. If the destination record is already newer than the source, the write is skipped entirely.

---

## Project Structure

```
src/
├── app/
│   ├── api/
│   │   ├── auth/hubspot/         # OAuth initiate, callback, disconnect
│   │   ├── auth/wix/             # Wix OAuth initiate, callback, disconnect
│   │   ├── webhooks/hubspot/     # HubSpot → Wix event receiver
│   │   ├── webhooks/wix/         # Wix → HubSpot event receiver
│   │   ├── forms/                # Wix form submission → HubSpot
│   │   ├── sync/                 # Manual sync trigger (for testing)
│   │   ├── mappings/             # Field mapping CRUD
│   │   ├── contacts/             # Mapped contact list
│   │   └── status/               # Dashboard stats + recent sync logs
│   ├── dashboard/page.tsx        # Main dashboard UI
│   └── page.tsx                  # Landing page
├── components/
│   ├── OAuthConnect.tsx          # Connect/Disconnect cards
│   ├── FieldMappingTable.tsx     # Mapping table with add/toggle/delete + validation
│   ├── SyncStatus.tsx            # Stats bar (total, success, error, skipped)
│   ├── SyncLog.tsx               # Audit log table
│   └── TestSync.tsx              # Test form + manual sync UI
└── lib/
    ├── hubspot.ts                # HubSpot API client + OAuth + Private App token support
    ├── wix.ts                    # Wix REST API client + OAuth helpers
    ├── sync.ts                   # Core bidirectional sync engine with loop prevention
    ├── db.ts                     # Prisma helpers (upsert, find, log)
    ├── encryption.ts             # AES-256 encrypt/decrypt for token storage
    └── logger.ts                 # Safe structured logger — strips PII and tokens
prisma/
└── schema.prisma                 # 4 models: Installation, ContactMapping, FieldMapping, SyncLog
```

---

## UTM Attribution Fields in HubSpot

After a form submission, these custom properties are created and populated on the HubSpot contact. You can find them under **Contact Information** in any contact record.

| HubSpot Property | Where it comes from |
|---|---|
| `utm_source` | `?utm_source` query parameter on the Wix page |
| `utm_medium` | `?utm_medium` query parameter |
| `utm_campaign` | `?utm_campaign` query parameter |
| `utm_term` | `?utm_term` query parameter |
| `utm_content` | `?utm_content` query parameter |
| `form_page_url` | Full URL of the page where the form was submitted |
| `form_referrer` | The site the visitor came from (`document.referrer`) |
| `form_submission_timestamp` | ISO 8601 timestamp of when the form was submitted |
| `wix_sync_id` | Internal UUID used for loop prevention |
| `wix_contact_id` | Wix contact ID — cross-reference back to Wix |
| `wix_site_id` | Wix site identifier |

---

## Tech Stack

- **Next.js 14** (App Router) — API routes + React dashboard
- **Prisma + SQLite** — zero-config relational storage, no external database needed
- **HubSpot CRM API v3** — contacts, properties, webhooks
- **Wix REST API v4** — contacts, OAuth
- **AES-256 (crypto-js)** — encrypted token storage at rest
- **Zod** — runtime schema validation on all API inputs
- **Tailwind CSS** — dashboard styling

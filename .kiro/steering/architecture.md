# WELLCOME TRANS — Architecture Steering

## Overview

WELLCOME TRANS is a **static single-page application** with no build step, no framework and
no server-rendered HTML. The entire client runs in the browser as vanilla HTML, CSS and
JavaScript. All cloud state is managed through Supabase. AI inference uses Firebase AI Logic
with a Supabase Edge Function fallback.

---

## Repository layout

```
/
├── index.html                         # Single HTML entry point
├── styles/
│   ├── tokens.css                     # CSS custom properties (design tokens)
│   └── global.css                     # All component and layout styles
├── scripts/
│   ├── supabase-config.js             # Public Supabase project URL + publishable key
│   ├── theme.js                       # Light/dark theme, applied before first paint
│   ├── cloud-sync.js                  # Supabase CRUD, storage, profile and chat sync
│   ├── document-intelligence.js       # PDF.js + Tesseract OCR + AI-assisted extraction
│   ├── evidence-receipt.js            # pdf-lib receipt and evidence PDF builder
│   ├── finance-intelligence.js        # CSV parser, reconciliation engine, anomaly detection
│   ├── firebase-config.js             # Public Firebase web config + appCheckSiteKey
│   ├── firebase-ai-bootstrap.js       # ES module; imports firebase-ai.js, sets window global
│   ├── firebase-ai.js                 # Firebase AI Logic SDK integration
│   ├── app.js                         # Main application: state, views, event handling
│   ├── motion.js                      # Count-up animation for metric cards
│   └── auth.js                        # Supabase auth gate (runs last)
├── supabase/
│   ├── schema.sql                     # Base schema: businesses, memberships, core tables, RLS
│   ├── fix-business-rls.sql           # create_business_for_current_user() SECURITY DEFINER RPC
│   ├── migrations/
│   │   ├── 20261114_cloud_record_sync.sql
│   │   ├── 20261114_transaction_dates_and_audit_events.sql
│   │   ├── 20261114_business_record_audit_triggers.sql
│   │   ├── 20261114_document_intelligence.sql   # Document extraction metadata/RLS
│   │   ├── 20261114_evidence_link_updates.sql
│   │   └── 20261115_cloud_profiles_and_assistant_chats.sql
│   └── functions/
│       └── smart-function/
│           └── index.ts               # Deno Edge Function: Gemini + Groq AI fallback
├── tests/
│   ├── finance-intelligence.test.js
│   ├── hybrid-ai-source.test.js
│   ├── test-ai-fallback-runtime.js
│   ├── run-phase4-checks.sh
│   ├── test-ai-resilience-source.sh
│   └── test-split-payment-source.sh
├── netlify.toml                       # Static site: publish = ".", no build command
└── styles/app.js                      # ORPHAN: older prototype, not loaded by index.html
```

`styles/app.js` is an older, stripped-down copy of the application that is not referenced
by `index.html`. It must not be treated as the active application code.

---

## Script load order

Scripts load in a specific order defined in `index.html`. This order is load-order-dependent
and must be preserved.

```html
<!-- CDN dependencies (defer) -->
<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2" defer></script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js" defer></script>

<!-- Application modules (defer, in order) -->
<script src="scripts/supabase-config.js" defer></script>   <!-- sets window.WELLCOME_CONFIG -->
<script src="scripts/theme.js" defer></script>              <!-- reads/writes localStorage before paint -->
<script src="scripts/cloud-sync.js" defer></script>         <!-- sets window.WELLCOME_CLOUD -->
<script src="scripts/document-intelligence.js" defer></script>
<script src="scripts/evidence-receipt.js" defer></script>
<script src="scripts/finance-intelligence.js" defer></script>
<script src="scripts/firebase-config.js" defer></script>    <!-- sets window.WELLCOME_FIREBASE_CONFIG -->

<!-- ES module bootstrap (NOT deferred — module semantics handle ordering) -->
<script type="module" src="scripts/firebase-ai-bootstrap.js"></script>

<!-- App and auth (defer) -->
<script src="scripts/app.js" defer></script>
<script src="scripts/motion.js" defer></script>
<script src="scripts/auth.js" defer></script>               <!-- runs last; controls app-shell visibility -->
```

`firebase-ai-bootstrap.js` is a native ES module (`type="module"`). It imports
`firebase-ai.js` using static ESM imports, then sets `window.WELLCOME_HYBRID_AI` and
dispatches `wellcome-hybrid-ai-ready`. The `app.js` file uses this window global when
the AI assistant fires its Ask action.

---

## Application state

All runtime state lives in a single `state` object inside the IIFE in `app.js`. It is not
a reactive framework; `render()` is called explicitly after every mutation.

```javascript
const state = {
  customers, orders, payments, expenses, evidence,
  customerCredits, refunds,
  paymentEvents, evidenceEvents, orderEvents,
  settings,
  auditEvents, auditLoading, auditError,
  view, dateFrom, dateTo
}
```

**Storage layers:**
- `localStorage`: all state keys, keyed as `wellcome:<businessId>:<key>`. Scope switches
  from `local-demo` to `business-<uuid>` on authentication.
- `IndexedDB` (`wellcome-evidence-files`): raw evidence file blobs. Metadata stays in
  `localStorage` and Supabase.
- Supabase: authoritative cloud store for customers, orders, payments, expenses, evidence
  metadata, evidence files (Storage bucket), business profile, assistant chats, audit events.

**Persistence function:**
```javascript
const persist = key => {
  localStorage.setItem(storageKey(key), JSON.stringify(state[key]));
  if (window.WELLCOME_CLOUD?.ready) window.WELLCOME_CLOUD.sync(key, state[key], ...);
}
```
Every write to state calls `persist(key)` which writes to `localStorage` and queues a
Supabase upsert through `cloud-sync.js`.

---

## Routing

Hash-based: `#overview`, `#orders`, `#payments`, `#customers`, `#expenses`, `#evidence`,
`#audit`, `#finance`, `#intelligence`, `#assistant`, `#settings`.

`setView(name)` updates `state.view`, writes the hash with `history.replaceState`, saves the
view to `localStorage` (`wellcome-last-view`), and calls `render()`. On fresh sign-in the app
always opens Overview; on page refresh it restores the saved view.

---

## Supabase backend

### Authentication

Supabase email+password with email confirmation. Session persistence and auto-refresh are
enabled. The client is created in `auth.js` after `window.wellcomeSupabase` is set, using the
publishable key from `window.WELLCOME_CONFIG`.

Authentication sequence:
1. `auth.js` runs and renders the auth gate over the hidden app shell.
2. On `SIGNED_IN`, `enterWorkspace()` loads or creates the user's business record via
   `create_business_for_current_user()` RPC.
3. `window.dispatchEvent(new CustomEvent('wellcome:authenticated', { detail: { user, business, fresh } }))`.
4. `app.js` listens for `wellcome:authenticated`, switches storage scope to the business UUID,
   loads local state, then calls `WELLCOME_CLOUD.hydrate()` in the background.

### Database schema

Core tables (all RLS-enabled, all scoped by `business_id`):

| Table | Purpose |
|---|---|
| `businesses` | Business workspace records; `owner_id` FK to `auth.users` |
| `business_memberships` | User-to-business role mapping (`owner`, `admin`, `staff`) |
| `customers` | Customer profiles |
| `orders` | Customer orders with `transaction_date`, `status`, `amount` |
| `payments` | Payment records with `transaction_date`, `method`, `reference`, `status` |
| `expenses` | Expense records with `expense_date`, `category`, `amount` |
| `evidence_documents` | Evidence metadata: `storage_path`, `mime_type`, `link_type`, `link_id` |
| `products` / `stock_movements` | Business-scoped product catalogue and auditable stock ledger |
| `wellcome_workspace_records` | Additive JSONB collections for credits, refunds, event histories, voice-note metadata and workspace settings |
| `evidence_extractions` | OCR + AI extraction results per document, upserted on analyse |
| `audit_events` | Append-only audit trail; INSERT via database trigger only |
| `wellcome_profiles` | Per-user business profile: owner name, profile image path |
| `assistant_chats` | AI conversation history: messages JSONB array |

### Row Level Security

All tables enforce RLS. The `is_business_member(uuid)` SECURITY DEFINER function is the
central guard used by every policy. Direct `INSERT` to `business_memberships` is not
permitted to authenticated users; membership is created by the `add_business_owner_membership`
trigger on `businesses INSERT`.

`audit_events` has no INSERT/UPDATE/DELETE policy for `authenticated`; only `service_role`
(database triggers) can write events. The `prevent_audit_event_mutation` trigger blocks any
UPDATE or DELETE.

### Cloud sync (`cloud-sync.js`)

Exposes `window.WELLCOME_CLOUD` with:

- `hydrate(localState, business)` — loads cloud records for `customers`, `orders`,
  `payments`, `expenses`, merges them with local-only records (cloud wins on matching IDs),
  then upserts local-only records back to cloud. Called once on `wellcome:authenticated`.
- `sync(table, records, customers, orders)` — queues a Supabase upsert via a serial Promise
  chain. Called by `persist()` on every state mutation.
- `loadAuditEvents(limit)` — reads from `audit_events`, ordered by `occurred_at` descending.
- `listEvidence()` / `uploadEvidence()` / `downloadEvidence()` / `deleteEvidence()` /
  `updateEvidenceLink()` — Supabase Storage + `evidence_documents` table operations.
- `loadWorkspaceProfile()` / `saveWorkspaceProfile()` / `uploadProfileImage()` — profile
  sync with `wellcome_profiles` and the existing `wellcome-profile-image` Storage bucket
  (singular). Do not create or target a second plural bucket.
- `loadAssistantChats()` / `saveAssistantChats()` / `deleteAssistantChat()` — chat sync
  with `assistant_chats`.

**Split-payment cloud mapping:** `parentPaymentId`, `allocatedAmount`, `splitRemainder`,
`splitAt` and `splitHistoryUpdatedAt` are mapped by `rowsFor('payments')` to the additive
columns in the existing shared `payments` table. Preserve this mapping and its regression
test. Do not re-run the migration on the already-updated shared project.

### Edge Function (`smart-function`)

Deployed to Supabase as a Deno function. Called from the browser as an authenticated
Supabase function invocation.

```
POST /functions/v1/smart-function
Authorization: Bearer <user-jwt>
Body: { question, context, history }
```

Flow:
1. Validates the JWT by calling `auth/v1/user` with the Supabase anon key.
2. Builds a system prompt from the workspace context (up to 24,000 chars of JSON).
3. Calls Gemini 2.5 Flash primary (`GEMINI_API_KEY` env secret).
4. Falls back to Groq Llama-3.3-70B (`GROQ_API_KEY` env secret) if Gemini fails.
5. Returns `{ answer, provider }` or `{ error, providerFailures, fallbackAvailable }`.

No AI provider key is ever sent to the browser. Both keys are Supabase Edge Function secrets.

---

## Firebase AI Logic integration

### Configuration (`firebase-config.js`)

```javascript
window.WELLCOME_FIREBASE_CONFIG = {
  apiKey, authDomain, projectId, storageBucket,
  messagingSenderId, appId,
  appCheckSiteKey: ""   // MUST be set for the deployment hostname before use
}
```

### Bootstrap (`firebase-ai-bootstrap.js`)

An ES module. Imports `firebase-ai.js`, attaches `window.WELLCOME_HYBRID_AI`, dispatches
`wellcome-hybrid-ai-ready`. Loads in parallel with `defer` scripts due to ES module
semantics; `app.js` reads `window.WELLCOME_HYBRID_AI` only inside the Ask click handler.

### AI module (`firebase-ai.js`)

Firebase JS SDK version **13.4.0**, loaded from `gstatic.com` CDN.

Inference mode: `InferenceMode.PREFER_ON_DEVICE`. When the device model is ready, inference
runs locally in Chrome. When it is not ready or unavailable, Firebase routes the request to
its cloud model.

**App Check:** `initializeAppCheck` with `ReCaptchaEnterpriseProvider`. `getToken()` is
called before every online Firebase AI request. The token is not required for a local-only
inference attempt while offline. Firebase's backend App Check enforcement is authoritative;
successful `getToken()` on the client does not prove server-side enforcement is configured.

**On-device model initialisation:** `initializeDeviceModel()` is called synchronously inside
the Ask button's click handler (before any `await`) to satisfy Chrome's transient user
activation requirement.

**Configured cloud model:** The source currently configures `gemini-3.5-flash-lite`.
Do not change this identifier based on an old audit note; verify against current Firebase AI
Logic documentation and a live request before changing model configuration. App Check
console enforcement remains a separate deployment-side verification.

**Inference chain in `app.js`:**
1. `window.WELLCOME_HYBRID_AI.prepareOnDeviceModel()` — called synchronously on Ask click.
2. `window.WELLCOME_HYBRID_AI.getHybridAnswer({ question, context, history })` — awaited.
3. On error, fall through to `window.WELLCOME_CLOUD.loadAssistantChats` → `smart-function`
   Edge Function invocation.
4. On Edge Function error, fall through to `manualAssistantFallback(question)`.

**Provenance label:** `result.response.inferenceSource` from the Firebase SDK is surfaced
as "Processed on this device" (`ON_DEVICE`) or "Processed in Firebase cloud" (`IN_CLOUD`).
An unknown or missing value is labelled "unconfirmed — source not reported by SDK".

---

## Finance Intelligence module (`finance-intelligence.js`)

A self-contained, deterministic module with no external dependencies. Exposes
`window.WELLCOME_FINANCE_INTELLIGENCE` with:

- `parseStatement(text)` — parses CSV bank statements with auto-delimiter detection
  (comma, semicolon, tab), BOM stripping, quoted-field handling, debit/credit column
  support, date normalisation and amount parsing. Returns `{ transactions, rejected, totalRows }`.
- `reconcileStatement(transactions, payments, expenses, dateWindow)` — one-to-one candidate
  allocation with duplicate detection, ambiguity handling and closest-date priority.
- `detectExpenseAnomalies(expenses, minimumDifference)` — per-category median baseline
  from at least three prior entries; flags the latest entry when it is ≥ 2× the median and
  the absolute difference exceeds the minimum threshold (default ₦5,000).
- `calculateEvidenceCoverage(orders, payments, expenses, evidence)` — counts expected vs.
  linked supporting documents, excluding cancelled orders and reversed payments.

---

## Document Intelligence module (`document-intelligence.js`)

Runs entirely in the browser. No document content leaves the device during extraction.

- **PDF text extraction:** PDF.js (CDN, already loaded). Reads text items from up to 20 pages.
- **Image OCR:** Tesseract.js v5 (lazy-loaded on first use). Creates a persistent cached
  worker per session.
- **Scanned PDF OCR:** Falls back to Tesseract when PDF text content is below 40 characters.
- **Field extraction:** Rule-based regex patterns for document type, amounts, dates,
  document numbers and currency.
- **AI-assisted pass:** Calls `smart-function` with the OCR text to improve structured field
  extraction. Falls back to rule-based results if the Edge Function is unavailable.
- **Cancellation:** Supports cancellation via a `control` object passed through every async
  step.

Requires the evidence file to be in Supabase Storage (`storagePath` present). Files are
downloaded via the authenticated Supabase client before processing.

---

## Evidence Receipt module (`evidence-receipt.js`)

Builds a formal PDF evidence receipt using `pdf-lib` (lazy-loaded from CDN with three
fallback URLs). The receipt includes document metadata, linked record details, extracted
field data and document history. The original file (PDF or image) can be appended to the
receipt PDF so one file contains both.

---

## Styling

Two CSS files, no preprocessor:

- `styles/tokens.css` — CSS custom properties for colours, typography, spacing, radii and
  transitions for both `[data-theme="light"]` (default) and `[data-theme="dark"]`.
- `styles/global.css` — all component styles, layout rules, responsive breakpoints and
  animation keyframes.

Responsive breakpoints: 1100 px (4-column → 2-column metrics), 760 px (mobile sidebar,
stacked layout), 390 px (single-column metrics), 360 px (compact padding), 350 px
(special-case layout).

---

## Deployment

Netlify static site. `netlify.toml` sets `publish = "."` with no build command. The
application is hash-routed; no SPA fallback redirect is needed.

There is no service worker. A fresh page load requires a network connection.

External dependencies loaded at runtime (not bundled):

| Dependency | Version | Load time |
|---|---|---|
| Supabase JS SDK | 2 (latest) | Eager (CDN, defer) |
| PDF.js | 3.11.174 | Eager (CDN, defer) |
| Firebase App, App Check, AI | 13.4.0 | Eager (ES module, gstatic CDN) |
| Tesseract.js | 5 (latest) | Lazy (first OCR action) |
| pdf-lib | 1.17.1 | Lazy (first evidence PDF download), three CDN fallbacks |
| Google Fonts (Inter, Plus Jakarta Sans) | — | Eager (CSS import) |

---

## Testing

All tests are source-level or local runtime. None prove live cloud, Firebase or mobile behaviour.

```bash
# Node.js tests (cross-platform)
node --test tests/hybrid-ai-source.test.js
node --test tests/finance-intelligence.test.js
node tests/test-ai-fallback-runtime.js

# Bash tests (Linux/macOS or WSL)
bash tests/run-phase4-checks.sh
bash tests/test-ai-resilience-source.sh
bash tests/test-split-payment-source.sh
```

All Node.js tests pass. Bash tests require a POSIX shell and are not runnable directly
on Windows PowerShell.

---

## Current maintenance notes

- `styles/app.js` is an older, stripped-down prototype and is not referenced by `index.html`.
  Do not load it or treat it as the active application. It is retained for historical context.
- The active profile-image client uses the verified singular Storage bucket `wellcome-profile-image`.
- Split-payment cloud mapping is implemented; preserve the five mapped fields and tests.
- The document-intelligence migration no longer has the previously reported trailing comma.
- `scripts/supabase-config.js` already points to the existing TRANS site. Do not replace it
  with a new hostname as part of routine source updates.

## Voice recording evidence (4 Dec 2026)

Business-activity voice notes retain both the editable transcript and the original MediaRecorder audio. Audio blobs are cached in the existing IndexedDB evidence store for offline recovery and uploaded to the existing private `wellcome-evidence` Supabase Storage bucket under `<business_id>/voice-notes/<note_id>/`. The `voice_notes` auxiliary JSONB record stores transcript, timestamp, MIME type, byte size and private Storage path; raw audio bytes must never be placed in localStorage or JSONB. Playback downloads through the authenticated Supabase client. Chat-question recordings are transient input and are not automatically added to business activity history. Failed cloud uploads remain explicitly marked as local/pending and are retried during authenticated workspace hydration.

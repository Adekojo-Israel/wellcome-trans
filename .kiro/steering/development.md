# WELLCOME TRANS — Development Steering

## Foundation rule

WELLCOME TRANS is built on the existing WELLCOME HYBRID application. **Do not rebuild
features from scratch.** Every change must start from the existing, working code and
extend or correct it. When a feature exists and works, preserve it exactly unless a
specific, verified improvement is being made.

---

## Technology constraints

The application is vanilla HTML, CSS and JavaScript. These constraints are deliberate and
must be respected:

- **No build step.** There is no bundler, transpiler or compilation step. Files are served
  as-is by Netlify. Do not introduce webpack, Vite, Rollup, Parcel or any equivalent.
- **No framework.** There is no React, Vue, Svelte or similar. Do not introduce component
  libraries or reactive frameworks.
- **No npm at runtime.** All dependencies are loaded from CDN URLs at runtime. Do not
  introduce `package.json` runtime dependencies that require a build step to bundle.
- **No TypeScript in browser scripts.** Edge Function code (`supabase/functions/`) uses
  TypeScript (Deno). Browser scripts (`scripts/`) are plain JavaScript.
- **ES modules only for Firebase bootstrap.** `firebase-ai-bootstrap.js` is a native ES
  module (`type="module"`). No other browser script uses ES module syntax. Do not change
  this without understanding the load-order implications.

---

## Coding conventions

### JavaScript

**Style inherited from the existing codebase:**

- Strict mode: every IIFE starts with `'use strict';`.
- IIFEs for encapsulation of non-module scripts: `(() => { ... })();`
- Single-character query helper used throughout `app.js`:
  ```javascript
  const $ = (s, root = document) => root.querySelector(s);
  ```
- Escaping helper for all HTML output — use it everywhere:
  ```javascript
  const esc = value =>
    String(value ?? '').replace(/[&<>"']/g, c =>
      ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  ```
- Currency formatting always uses the `money()` helper:
  ```javascript
  const money = value =>
    new Intl.NumberFormat('en-NG', {
      style: 'currency', currency: 'NGN', maximumFractionDigits: 2
    }).format(Number(value) || 0);
  ```
- UUID generation uses `crypto.randomUUID()` with a UUID-v4 fallback:
  ```javascript
  const id = () => window.crypto?.randomUUID ? window.crypto.randomUUID() : /* fallback */;
  ```
- Timestamps are always ISO 8601: `const now = () => new Date().toISOString();`
- Local date strings are `YYYY-MM-DD`: `const localDate = (value = new Date()) => ...`

**Rules:**

- Never concatenate raw user input into HTML strings. Always use `esc()`.
- Never use `eval()` or `new Function()`.
- Do not use `document.write()`.
- Keep `state` mutations synchronous and always call `persist(key)` after mutating a
  state key that must be saved.
- Do not add new global variables other than `window.WELLCOME_*` namespace globals for
  cross-module communication.
- Keep view functions (`overview()`, `ordersPage()`, etc.) as pure functions that return
  HTML strings. Do not attach event listeners inside them; use `data-action` attributes
  and the global `handleAction(action, element)` delegated handler.

### CSS

- All colour, spacing and typography values must use the CSS custom properties defined in
  `styles/tokens.css`. Do not hardcode hex colours, pixel values or font names in
  `global.css` where a token exists.
- Do not add a third CSS file. All styles go in `styles/global.css`.
- Mobile-first adjustments use `max-width` media queries matching the existing breakpoints:
  1100 px, 760 px, 390 px, 360 px, 350 px.
- Respect `@media (prefers-reduced-motion: reduce)` — the existing skeleton animation
  keyframe is already guarded; new animations must follow the same pattern.
- Dark theme support: every new component that uses background, text or border colours
  must include overrides under `[data-theme="dark"]` or use tokens that already have
  dark-theme values.

### HTML

- `index.html` is the single entry point. Do not create additional HTML pages.
- All new navigation entries in the sidebar must add a corresponding `data-view` anchor and
  an entry to the `allowedViewNames` array in `app.js` and the `setView()` allowed-list.
- Keep `<head>` script order exactly as documented in `architecture.md`. New scripts that
  depend on `window.WELLCOME_CLOUD` or `window.WELLCOME_FIREBASE_CONFIG` must load after
  the files that set those globals.

### SQL migrations

- Every new migration file must be named with the format `YYYYMMDD_description.sql` and
  placed in `supabase/migrations/`.
- Every migration must be safe to run more than once (`IF NOT EXISTS`, `OR REPLACE`,
  `ON CONFLICT DO NOTHING`, idempotent `UPDATE` patterns).
- Every new table must have RLS enabled and at least one policy before the migration ends.
- New columns on existing tables must use `ADD COLUMN IF NOT EXISTS`.
- Do not `DROP` existing tables, columns or policies unless the migration is explicitly a
  corrective fix and the dropped item is replaced in the same migration.
- Fix the known trailing-comma bug in `20261114_document_intelligence.sql` before running
  it; do not work around it by running partial SQL manually.

---

## Verifying existing functionality before changes

Before modifying any file, verify what it currently does:

1. Read the full file, not just the section you intend to change.
2. Run the relevant tests to confirm they pass on the current code before your change.
3. If the change touches `app.js`, run all three Node.js tests after the change:
   ```
   node --test tests/hybrid-ai-source.test.js
   node --test tests/finance-intelligence.test.js
   node tests/test-ai-fallback-runtime.js
   ```
4. Run `node --check scripts/<file>.js` on every browser script you modify.
5. If the change touches `finance-intelligence.js`, re-run
   `node --test tests/finance-intelligence.test.js`.

---

## Testing requirements

### What must be tested

Every new feature or bug fix must be accompanied by at least one of:

- A new assertion in an existing Node.js test file, or
- A new test file following the existing pattern, or
- An explanation in a changelog entry of why source-level testing is not applicable (e.g.,
  the change is to a CSS token value).

### What the existing tests cover

| Test | Coverage |
|---|---|
| `tests/finance-intelligence.test.js` | CSV parsing, reconciliation, anomaly detection, evidence coverage — all deterministic paths |
| `tests/test-ai-fallback-runtime.js` | Manual AI fallback: balance queries, expense summary, unlinked payments, inventory disclosure, clarifying questions |
| `tests/hybrid-ai-source.test.js` | Firebase AI SDK wiring, App Check token call, `PREFER_ON_DEVICE` mode, `inferenceSource` capture, bootstrap HTML inclusion |
| `tests/run-phase4-checks.sh` | JS syntax, transaction date fields, audit SQL structure, sticky nav, responsive breakpoints |
| `tests/test-ai-resilience-source.sh` | Local fallback function presence, Groq/Gemini wiring in Edge Function, absence of provider secrets in browser scripts |
| `tests/test-split-payment-source.sh` | Split payment function hooks, amount arithmetic |

### What the tests do NOT cover

Do not claim these are tested until a live test with the stated environment is documented:

- Live Supabase authentication
- Live Supabase record read/write or cross-device sync
- Firebase App Check token issuance
- Firebase cloud or on-device inference
- Mobile layout or touch interactions
- Offline behaviour or service worker
- Browser rendering of any view

---

## Maintainability

### File responsibilities — do not blur them

| File | Sole responsibility |
|---|---|
| `supabase-config.js` | Supabase project URL, publishable key, siteUrl. Nothing else. |
| `firebase-config.js` | Firebase project config, appCheckSiteKey. Nothing else. |
| `theme.js` | Read and apply saved theme preference. Nothing else. |
| `finance-intelligence.js` | Deterministic financial calculations. No DOM, no network, no state. |
| `cloud-sync.js` | Supabase read/write. No rendering, no routing. |
| `firebase-ai.js` | Firebase AI Logic SDK. No DOM, no Supabase, no rendering. |
| `firebase-ai-bootstrap.js` | Import firebase-ai.js, set window global, dispatch event. 4 lines maximum. |
| `document-intelligence.js` | OCR, field extraction. No rendering. |
| `evidence-receipt.js` | PDF receipt building. No network except CDN loading. |
| `motion.js` | Count-up animation on metric cards. No state mutations. |
| `auth.js` | Supabase auth gate. No business logic beyond workspace entry. |
| `app.js` | All application views, state, event handling and routing. |

### `app.js` length

`app.js` is intentionally a single large file following the existing convention. Do not
split it into modules without a specific, agreed reason — the existing load-order and global
state approach depends on it being a single IIFE. If a view grows complex enough to warrant
extraction, follow the pattern of `finance-intelligence.js` and `document-intelligence.js`:
a self-contained IIFE that exposes a `window.WELLCOME_*` global.

### Adding a new view

1. Write a function `newViewPage()` that returns an HTML string.
2. Add `newView` to the `allowedViewNames` array and to the `pages` object in `render()`.
3. Add a `<a href="#newView" data-view="newView">` entry to the sidebar nav in `index.html`.
4. Add a `breadcrumb` label entry if the view name is not auto-capitalised correctly.
5. If the view has a date filter, add `dateFilterBar()` and filter records with `inDateRange()`.
6. Run all Node.js tests to verify no regressions.

### Adding a new state key

1. Add the key to the `state` object initialisation in `app.js`.
2. Add a `read('newKey', defaultValue)` call in both the initial state and the
   `wellcome:authenticated` handler (which re-reads all state after the scope switches).
3. Call `persist('newKey')` after every mutation.
4. If the key must be cloud-synced, add it to `tables` in `cloud-sync.js` and add the
   column mapping to `rowsFor()` and the reverse mapping in `hydrate()`.

---

## Deployment safeguards

### Before every deployment

Run all three Node.js tests and confirm they pass:
```
node --test tests/hybrid-ai-source.test.js
node --test tests/finance-intelligence.test.js
node tests/test-ai-fallback-runtime.js
```

Run `node --check` on every modified browser script.

Confirm:
- `appCheckSiteKey` in `scripts/firebase-config.js` is set to the reCAPTCHA Enterprise key
  registered for the deployment hostname. An empty string means Firebase AI Logic is entirely
  non-functional.
- `siteUrl` in `scripts/supabase-config.js` matches the deployed hostname. A blank value
  causes email auth links to redirect to the wrong URL.
- No AI provider keys, service-role keys or private credentials appear in `scripts/*.js`.

### Never deploy

- With `appCheckSiteKey: ""` and claim that Firebase AI Logic is functional.
- With `siteUrl: ""` on a production deployment where email auth is in use.
- Without running the Node.js tests.
- After running SQL migrations that have not been reviewed for safety.
- After connecting the competition copy to the production Supabase project (keep them
  separate; the competition copy uses its own Netlify site).

### Netlify configuration

`netlify.toml` sets `publish = "."` and no build command. Do not add a build command unless
a build step is introduced. Do not add SPA redirect rules; the application is hash-routed
and does not need them.

---

## Changelog discipline

Every meaningful change must be recorded in a changelog file at the repository root. Use
the existing naming convention:

```
WELLCOME-TRANS-v<version>-<short-description>-CHANGELOG.md
```

Each entry must clearly distinguish:
- What was changed and why.
- What was tested and how.
- What is **not yet tested** (live browser, auth, mobile).
- What known issues remain.

Do not describe a feature as working if only source-level checks have passed. Use
"source-level checks pass" and "live browser test: not yet performed" explicitly.

---

## Known issues that must be fixed before launch

These are pre-existing bugs found during the initial audit. They must be resolved before
the Kiroween 2026 submission is considered complete.

| ID | Priority | File | Action required |
|---|---|---|---|
| B1 | Critical | `supabase/migrations/20261114_document_intelligence.sql` | Remove trailing comma after `processed_at` column definition. |
| B2 | Critical | `scripts/firebase-ai.js` | Replace `"gemini-3.5-flash-lite"` with the correct current Firebase AI Logic model name. |
| B3 | Critical | `scripts/supabase-config.js` | Set `siteUrl` to the final Netlify hostname after deployment. |
| B4 | High | `cloud-sync.js` + schema | Add split-payment columns to Supabase `payments` table and mapping in `cloud-sync.js`. |
| B5 | Low | `styles/app.js` | Add a prominent comment at the top making clear this is an orphaned prototype, or remove it after confirming it is unreferenced. |

Additionally, `appCheckSiteKey` must be set in `scripts/firebase-config.js` before the
Firebase AI Logic feature can be demonstrated. This requires deploying to Netlify, obtaining
the hostname, and registering a reCAPTCHA Enterprise key for that hostname in the Firebase
Console.


## 2026-12-01 verified implementation update
- Split-payment cloud round-trip now maps `parentPaymentId`, `allocatedAmount`, `splitRemainder`, `splitAt`, and `splitHistoryUpdatedAt` to additive payment columns. Apply `supabase/migrations/20261201_split_payment_cloud_sync.sql` before deploying this code.
- Removed the trailing comma in the `evidence_extractions` table definition in `20261114_document_intelligence.sql`.
- Added `tests/split-payment-cloud-sync.test.js` to guard the mapping and migration assumptions.
- Do not change Firebase model configuration based only on earlier audit claims: the current official Firebase AI Logic model list includes `gemini-3.5-flash-lite`. Runtime App Check configuration also remains deployment-specific and was not changed.

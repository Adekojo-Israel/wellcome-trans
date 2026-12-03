# WELLCOME TRANS

**Know Every Transaction. Trust Every Record.**

WELLCOME TRANS is a transaction intelligence and financial investigation workspace for small businesses. It helps owners connect business records, supporting evidence and reconciliation signals so they can investigate discrepancies and understand recorded money movement.

**Technical lineage disclosure:** This competition archive is based on the existing WELLCOME HYBRID vanilla JavaScript application. It retains that application's business-management, evidence, reconciliation and hybrid-AI foundations, with TRANS-specific positioning and transaction-investigation work added. It is not represented as a wholly new codebase. Confirm the actual repository creation and commit history before making any claim that the project was created during the Kiroween submission period.

> **Status note:** This repository is a competition copy. The original WELLCOME application and its Supabase project are not replaced. Firebase App Check cannot be used until a reCAPTCHA Enterprise site key is registered for the final deployment hostname and configured below. Live Firebase, Supabase, cross-device, mobile and on-device tests must be completed on the deployed site before claiming those results.

## Problem

Small businesses often keep customer, order, payment, expense and supporting-document information across disconnected tools. That makes it difficult to understand what happened, trace supporting evidence and investigate mismatches. WELLCOME keeps those records connected and provides decision support without treating AI suggestions as verified financial evidence.

## Target users

Small-business owners and operators who need to record activity, organize supporting documents, review cash movement and understand their business records.

## Existing WELLCOME capabilities retained

- Overview/dashboard and business profile
- Customers, orders, payments and expenses
- Evidence register, receipt/document processing and evidence links
- Evidence intelligence and business evidence graph
- Audit history and finance/reconciliation tools
- Split-payment allocation and payment history
- Business-aware AI assistant and conversation history
- Supabase authentication and business-scoped cloud synchronization for supported records
- Settings, appearance/theme controls, notifications and guided product tour
- Local browser storage for workspace data and evidence-file handling

The exact cloud-synchronized data scope depends on the included Supabase client implementation and migrations. Do not infer that every browser interaction or file blob is synchronized.

## WELLCOME TRANS transaction-case investigation

The Finance & Reconciliation view now lets an owner generate a structured JSON case report for a recent payment or expense. The report brings together the selected workspace record, its directly related order or split-payment records, explicitly linked evidence, and conservative review findings such as missing linked evidence or an unallocated payment. It labels the report `REVIEW_REQUIRED`, records its scope, and includes limitations. It does not verify bank settlement, authenticate documents, infer fraud, or change financial records.

## What this build includes from its HYBRID foundation

- Firebase AI Logic JavaScript SDK integration using the Google AI backend.
- `PREFER_ON_DEVICE` hybrid inference mode.
- Chrome desktop Prompt API model initialization initiated from the user's Ask action.
- Firebase cloud-hosted inference fallback when on-device inference is unavailable.
- Response provenance label sourced from Firebase AI Logic's `inferenceSource` (`ON_DEVICE` or `IN_CLOUD`); unknown values are not presented as confirmed.
- Firebase App Check initialization with reCAPTCHA Enterprise and explicit client token acquisition before Firebase AI Logic requests.
- Existing authenticated Supabase Edge Function `smart-function` remains the next provider fallback; its existing Gemini/Groq logic is preserved.
- Existing local/manual business-aware fallback remains available when cloud providers fail.

## Hybrid inference architecture

1. The signed-in user asks the WELLCOME AI assistant a question.
2. The app prepares the device model from the user interaction, as required by Chrome's user-activation rules.
3. Firebase App Check is initialized with the registered reCAPTCHA Enterprise site key. When online, the client obtains an App Check token before calling Firebase AI Logic; it does not make token refresh a prerequisite for a local-only inference attempt while offline.
4. Firebase AI Logic uses `InferenceMode.PREFER_ON_DEVICE`. If supported and ready, inference runs on-device; otherwise Firebase AI Logic uses its configured cloud model.
5. The response's `inferenceSource` is saved with the assistant message and shown as **Processed on this device** or **Processed in Firebase cloud**. An unknown value is explicitly labelled unconfirmed.
6. If Firebase AI Logic fails, the app invokes the existing authenticated Supabase Edge Function named `smart-function`.
7. If that also fails, the local/manual fallback answers only from locally available business records and discloses limitations.

On-device inference is not guaranteed. Firebase's current web guidance requires desktop Chrome version 139 or later with the required Chrome flags and sufficient storage for the model download. The model download may take several minutes. Mobile Chrome support is not claimed by this project.

## App Check / reCAPTCHA Enterprise setup

The repository intentionally does **not** contain a reCAPTCHA site key. A key is specific to the production hostname and must be configured by the project owner.

1. Deploy this competition copy to its own Netlify site and record the final `*.netlify.app` hostname.
2. In the correct Google Cloud project, enable the reCAPTCHA Enterprise API and create a **Web** score-based key restricted to that hostname. Do not add localhost to the production key.
3. In Firebase Console → App Check, register this Firebase web app with the reCAPTCHA Enterprise provider and the same site key.
4. In `scripts/firebase-config.js`, set `appCheckSiteKey` to that public site key.
5. Confirm Firebase AI Logic App Check metrics and enforcement configuration in Firebase Console. Do not disable enforcement to make a failed request pass.
6. Redeploy and test a real Firebase AI Logic request. The client code obtains a token and records that it was obtained, but successful token acquisition alone does not prove server-side enforcement is configured correctly.

The Firebase web API key is a public project identifier, not a reCAPTCHA key and not a private service credential.

## Supabase integration

The app continues to use the existing Supabase project configured in `scripts/supabase-config.js` and its existing publishable key. The existing Edge Function is `smart-function`.

- Do not replace the production Supabase project.
- Do not publish a service-role key, database password or provider secret.
- Review the included migrations and the actual production schema before applying anything. This repository does not automatically apply SQL migrations.
- Do not run the included SQL against production without a separate backup, schema review and explicit authorization.
- Update `siteUrl` in `scripts/supabase-config.js` to the competition hostname and configure the matching Supabase Auth redirect allow-list before testing email links.

## Run locally

This is a static HTML/CSS/vanilla JavaScript application. Serve the repository root over HTTP; do not open `index.html` with a `file://` URL.

For example, with Python installed:

```bash
python -m http.server 8000
```

Then open `http://localhost:8000`. Firebase App Check's production reCAPTCHA key must not be reused for localhost. Use a separate development App Check setup if local Firebase requests are required.

## Configuration

- `scripts/supabase-config.js`: Supabase project URL, publishable key and deployed `siteUrl`.
- `scripts/firebase-config.js`: Firebase public web configuration and deployment-specific reCAPTCHA Enterprise site key.
- Supabase Edge Function secrets (Gemini/Groq and any other provider credentials) remain server-side in Supabase.

Never put service-role keys, service-account JSON, private API keys, database passwords or customer exports in this repository.

## Deploy to Netlify

Deploy this repository as a **new** Netlify site. Do not connect it to or overwrite the existing WELLCOME production site. The publish directory is the repository root; no build command is required. After obtaining the final hostname, complete the App Check and Supabase redirect setup above, then test the hosted site itself.

## Testing

Run the included source-level checks from the repository root:

```bash
bash tests/run-phase4-checks.sh
bash tests/test-ai-resilience-source.sh
bash tests/test-split-payment-source.sh
node --test tests/hybrid-ai-source.test.js
node tests/test-ai-fallback-runtime.js
node --test tests/finance-intelligence.test.js
```

These are source-level and local runtime tests. They do **not** prove live Supabase authentication, cross-device synchronization, Firebase App Check enforcement, Firebase cloud inference, on-device inference, offline recovery or mobile-browser operation. See `IMPLEMENTATION-STATUS.md` for the audit and current verification status.

## Offline behaviour and limitations

The app retains browser-local records and a local/manual AI fallback. Cloud authentication, Supabase-backed records and cloud AI require connectivity. This build does not include a service worker or an offline application-shell cache; do not claim that a fresh visit can load the complete interface without a network connection. No durable queued-write synchronization guarantee is claimed. Supported on-device AI can potentially operate without cloud inference after the model has been downloaded and initialized, subject to Chrome/device support.

## Browser/platform requirements

- General application: modern browser with JavaScript, local storage and network access for cloud features.
- On-device web inference: desktop Chrome 139+ with the required Prompt API / Gemini Nano capability and flags; verify availability on the actual device.
- Mobile: responsive UI should be tested on a real device. This project does not claim mobile on-device inference.

## Demo

YouTube demo: **ADD PUBLIC DEMO URL AFTER RECORDING AND REVIEW**

## License

Apache License 2.0. See [LICENSE](LICENSE).

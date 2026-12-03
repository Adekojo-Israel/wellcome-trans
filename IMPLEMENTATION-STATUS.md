# WELLCOME HYBRID — implementation and verification status

Audit date: 30 November 2026

## Source audit

- Compared the original WELLCOME v0.37 `source/` tree with the supplied `WELLCOME-HYBRID-NETLIFY-READY` archive.
- Original source contains 51 files; the prepared archive contains all 51 original files plus four additions/packaging files. No original source file is missing from the prepared archive.
- The prepared archive's `scripts/app.js` and `index.html` differ from the original; the other original source files match byte-for-byte.
- The prepared archive includes the existing Supabase project URL and publishable key, and uses the existing Edge Function name `smart-function`.
- The prepared archive includes Firebase AI Logic modules, but App Check's site-key field is blank. It therefore cannot make Firebase AI Logic requests until deployment-specific App Check setup is completed.
- The prepared README contained stale statements claiming core business records were local-only. This competition README has been rewritten to describe the actual implementation more carefully and to disclose limits.
- The source contains no service worker or offline app-shell cache. Local storage exists, but a fresh offline page load and durable offline write queue are not established.

## Changes in this competition copy

- Preserved the complete prepared application source and assets in a separate folder.
- Added explicit App Check token acquisition (`getToken`) before Firebase AI Logic generation. This is a client-side token acquisition check, not proof of Firebase Console enforcement.
- Added a response provenance label that reports `ON_DEVICE` or `IN_CLOUD` from the Firebase SDK response and labels unknown provenance as unconfirmed.
- Added a README, `.gitignore`, Netlify static-site configuration and Apache-2.0 license.
- No production Supabase SQL was run, no production records were modified, and no original application was overwritten.

## Automated tests

The following source-level tests were run against the competition source tree and passed:

- `run-phase4-checks.sh`
- `test-ai-resilience-source.sh`
- `test-split-payment-source.sh`
- `test-ai-fallback-runtime.js`
- `node --test source/tests/finance-intelligence.test.js`

These checks validate source-level wiring and selected local financial/fallback behaviours only. A local HTTP server returned 200 for the project root; a headless Chromium runtime attempt did not complete, so browser rendering remains NOT TESTED.

## Required live tests — not yet performed

| Test | Result | Evidence / reason |
|---|---|---|
| JavaScript syntax | PASS | All application JavaScript files passed `node --check` after the competition-copy changes. |
| Original feature source retained | PASS | All 51 original source files are present; prepared app/index differences were reviewed. |
| Settings and guided tour runtime | NOT TESTED | No browser session available in this audit. |
| Supabase authentication | NOT TESTED | Requires live browser/account authorization. |
| Supabase record read/write | NOT TESTED | Requires live browser/account authorization and production schema state. |
| Cross-device sync | NOT TESTED | Requires two authenticated sessions/devices and a controlled test record. |
| Firebase initialization | NOT TESTED | Requires deployed browser runtime and valid App Check setup. |
| App Check token | NOT TESTED | No deployment hostname or reCAPTCHA Enterprise site key has been supplied/configured. |
| Firebase cloud inference | NOT TESTED | Blocked until App Check is configured and a live request is tested. |
| On-device inference | NOT TESTED | Requires supported desktop Chrome, flags, device capability and model initialization. |
| Offline fallback/recovery | NOT TESTED | Source-level local fallback checks pass; no real browser network-offline test or durable sync queue test. |
| Mobile responsiveness | NOT TESTED | Requires real-device browser test. |

## Exact remaining actions

1. Create a new Netlify site for this competition copy and obtain its final hostname.
2. Create/register a reCAPTCHA Enterprise Web key for that hostname; set `appCheckSiteKey` in `scripts/firebase-config.js`.
3. Configure Firebase App Check for the web app and confirm Firebase AI Logic enforcement/metrics.
4. Set the competition site's Supabase Auth `siteUrl` and redirect allow-list without changing the production database or project.
5. Run the deployed browser tests, including a second signed-in browser/device for cross-device sync.
6. Test on-device inference on supported desktop Chrome and capture the SDK-reported source.
7. Test mobile layout and offline behaviour on actual devices.
8. Review the final public Git history for secrets before pushing; obtain the user's explicit confirmation before making the source repository public.
9. Record and publish the demo, then complete the hackathon submission.

Do not represent any NOT TESTED item as passed.

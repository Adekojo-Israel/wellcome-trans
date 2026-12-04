# WELLCOME TRANS v0.37 — Final readiness polish

Date: 4 December 2026

## Changes

- Corrected profile-image Storage client configuration to use the existing verified shared bucket `wellcome-profile-image` (singular), avoiding a second bucket name.
- Replaced the sign-out error's native browser alert with a clear in-app toast message.
- Reduced nested dashboard entrance motion while preserving metric, panel and list animations.
- Increased saved voice-note playback and deletion controls to 40px touch targets; preserved the approved recording panel layout.
- Retained the existing reduced-motion CSS behaviour.
- Added conservative Netlify security headers; microphone access remains enabled for this origin.
- Corrected README, deployment instructions and Kiro steering so they describe the existing TRANS site, current profile bucket and completed split-payment / document-migration work.
- Marked historical SQL instructions that use the plural profile bucket as non-current; no SQL was executed.

## Verification

- JavaScript syntax checks passed for all active scripts and the retained legacy prototype file.
- `node --test tests/*.test.js`: 28 passed, 0 failed.
- `node tests/test-ai-fallback-runtime.js`: passed.
- `bash tests/run-phase4-checks.sh`: passed.
- `bash tests/test-ai-resilience-source.sh`: passed.
- `bash tests/test-split-payment-source.sh`: passed.
- Netlify TOML parsed successfully.
- Static `index.html` has no duplicate IDs or missing local script/style references.
- Local HTTP smoke check returned the expected `index.html`.
- ZIP integrity check passed after packaging.

## Not tested in this environment

- Live profile-image upload/download against Supabase Storage.
- Live sign-in/out against the production Supabase project.
- Two-device voice-note create/delete and AI chat sync after deployment.
- Live Firebase AI Logic / App Check request.
- Actual mobile and desktop visual rendering, microphone permission prompts or transcription.
- Netlify response headers on the deployed hostname.

No database schema, RLS policy, Storage bucket, Supabase project, Firebase project, Original WELLCOME source or WELLCOME HYBRID source was changed. No deployment was performed.

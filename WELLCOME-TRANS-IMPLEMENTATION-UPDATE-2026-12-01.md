# WELLCOME TRANS — implementation update (2026-12-01)

This update is based on the supplied WELLCOME HYBRID project archive.

## Changes made
- Fixed the trailing comma in the `evidence_extractions` table definition in `supabase/migrations/20261114_document_intelligence.sql`.
- Added `supabase/migrations/20261201_split_payment_cloud_sync.sql`, an additive migration for split-payment parent links and allocation history.
- Updated `scripts/cloud-sync.js` so split-payment metadata is written to Supabase and restored during hydration.
- Added `tests/split-payment-cloud-sync.test.js`.
- Updated Kiro steering notes to reflect the implementation and deployment dependency.

## Verification
- All supplied Node and shell test suites passed.
- All first-party JavaScript files in `scripts/` passed `node --check`.
- This was source-level verification only. No live Supabase migration was applied, no live browser session was run, and no production deployment was made.

## Deployment requirement
Apply `supabase/migrations/20261201_split_payment_cloud_sync.sql` in the Supabase SQL Editor before deploying this code. The migration is additive and retains existing payment rows with null/zero defaults.

## Intentionally unchanged
- Firebase App Check site key and Supabase auth `siteUrl` were not edited because the archive's local values may differ from the user's already-tested deployment configuration.
- Firebase model name `gemini-3.5-flash-lite` was not changed; it is listed in the current Firebase AI Logic supported-model documentation.

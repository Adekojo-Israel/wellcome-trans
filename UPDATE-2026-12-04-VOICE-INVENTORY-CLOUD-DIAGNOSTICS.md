# WELLCOME TRANS update — 4 December 2026

This update is based on the supplied voice-recording diagnostic ZIP. It preserves the existing vanilla JS application, Supabase project configuration, Firebase configuration, Netlify configuration, and `.kiro` files.

## Changes

- Voice recording now waits briefly for the browser speech-recognition `onend` event before deciding whether cloud transcription is needed. This reduces the race where the recorder stopped before the final speech result arrived.
- Cloud transcription now has a 35-second timeout and reports the failure rather than leaving the user waiting indefinitely.
- The recording controls remain visible/disabled in the correct state while recording is being finalised.
- Adding a customer with an identical name now asks whether to use the existing customer or create a separate customer.
- Creating an order with an identical customer name now asks whether to link the existing customer or create a separate customer.
- Adding a product with an identical name now asks whether to use the existing product (and record entered quantity as restock) or create a separate product. A duplicate SKU is blocked for a new product.
- Inventory cloud errors now display the actual Supabase query error and code, with a Retry button. The misleading instruction to apply the migration for every possible error has been removed.
- Inventory writes are blocked while cloud sync is unavailable, so new inventory entries are not silently saved only on the current device.

## Database / deployment

- No SQL migration was changed or added. The existing `20261204_inventory_catalogue_and_stock_ledger.sql` is preserved.
- Do not rerun the migration just because the old warning appeared. Deploy this update, open Inventory, and read the exact error shown if the connection still fails.
- The existing Supabase `smart-function` deployment and its `GEMINI_API_KEY` / `GROQ_API_KEY` secrets are unchanged.
- Update the existing GitHub repository and existing Netlify site only after local verification.

## Verification performed

- `node --check` passed for all JavaScript files in `scripts/`.
- ZIP integrity test passed.
- No live browser recording, live Supabase query, or live cloud transcription test was performed in this environment. Those remain to be verified in the deployed app.

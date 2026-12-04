# Voice recording reliability patch — 2026-12-04

## Included fixes
1. Start/Stop controls and recording status are restored after app re-render; duplicate starts are blocked while recording is starting, active, or finalising.
2. Live transcript updates target the current rendered UI.
3. New audio objects upload to the existing private `wellcome-evidence` bucket with `upsert: false` on a unique business-scoped path. This avoids the extra Storage permissions needed for upsert.
4. Voice metadata sync is attempted even when audio upload fails; the local audio remains available in IndexedDB.
5. Detailed Supabase Storage error code/status is surfaced where supplied by the SDK.
6. Starting playback of any saved voice note pauses all other audio elements globally.

## Scope protection
- No SQL, table, column, RLS policy, bucket, or Supabase project changes.
- No changes to Original WELLCOME or WELLCOME HYBRID source.
- No deployment performed.

## Checks
- `node --check` passed for `scripts/*.js` and `styles/app.js`.
- `node --test tests/*.test.js`: 16 passed, 0 failed.
- Live microphone, Storage permissions, cross-device download/playback, and deployed-browser behavior remain unverified.

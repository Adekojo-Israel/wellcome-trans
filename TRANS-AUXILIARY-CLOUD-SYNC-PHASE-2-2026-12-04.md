# WELLCOME TRANS — Auxiliary Cloud Sync Phase 2

## Implemented
- Added business- and user-scoped cloud loading/upserting for `customerCredits`, `refunds`, `paymentEvents`, `evidenceEvents`, `orderEvents`, `voice_notes`, and workspace settings (stored as `workspace_settings`) using the additive `wellcome_workspace_records` table.
- Existing device-only records are merged with cloud records by record ID during sign-in, then uploaded.
- Subsequent saves synchronize records to the cloud; removals are synchronized within the signed-in user's own business/collection scope.
- Voice-note create/delete now invokes the auxiliary cloud sync path.
- Existing primary tables and existing cloud sync functions were left in place.

## Important limitations / verification
- This ZIP does not alter Original WELLCOME or WELLCOME HYBRID source code or their database tables.
- Because all applications share Supabase, the new table's RLS must permit only the authenticated user and a business membership they hold. RLS is enabled, but the actual policies have not yet been inspected; do not deploy until those policies are verified.
- The upsert conflict target matches the verified primary key `(business_id, collection_name, record_id)`. The `workspace_settings` collection name matches the database CHECK constraint supplied during verification. Its record ID is user-specific (`<auth-user-id>:workspace-settings`) so two members of the same business do not collide on the table's three-column primary key.
- Existing local records are not migrated until a signed-in TRANS session successfully completes cloud hydration.
- No live Supabase, browser, cross-device, or production deployment test was performed here.
- Binary evidence files already stored only in browser IndexedDB are not migrated by this phase. Their migration needs a separate upload-and-verify path.
- Settings sync is user-scoped; business profile fields continue to use the existing `businesses` / `wellcome_profiles` paths.

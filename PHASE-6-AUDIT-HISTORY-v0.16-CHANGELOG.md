# WELLCOME Phase 6 — Audit history UI v0.16

- Added a read-only `loadAuditEvents()` method to the authenticated cloud-sync layer.
- Added an Audit history navigation page that reads only the active business' `audit_events`.
- Shows event type, database timestamp, actor identifier, record identifier, source and captured field values.
- Supports manual refresh and explicit loading/error/empty states.
- Does not grant browser users direct insert, update or delete access to the audit table.
- Existing records are not backfilled; the timeline reflects events captured after triggers are installed.

This package includes the existing v0.15 SQL trigger migration unchanged. The UI requires that migration to have been successfully applied in Supabase.

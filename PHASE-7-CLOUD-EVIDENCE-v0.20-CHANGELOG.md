# WELLCOME v0.20 — Private Cloud Evidence

## Implemented
- Private Supabase Storage bucket integration using the `wellcome-evidence` bucket created by the supplied SQL migration.
- Business-scoped evidence metadata reads from `public.evidence_documents`.
- Evidence uploads write the file to private Storage and then create its metadata row; if metadata insertion fails, the uploaded object is rolled back.
- Cloud download supports document preview and original-file download.
- Evidence removal deletes the private object and its business-scoped metadata row.
- Existing browser-only evidence is preserved. When its IndexedDB blob is available, the app attempts to migrate it into private cloud storage after business sign-in.
- Evidence list is hydrated from Supabase for the active business.

## Limits / verification
- This requires the `WELLCOME-cloud-evidence-migration.sql` migration to have run successfully.
- Static JavaScript syntax and ZIP integrity are checked. Live Supabase upload, download, RLS enforcement and cross-device retrieval still require testing in the user's workspace.
- This is Supabase cloud storage, not direct UGREEN NAS storage.
- Existing files without an available IndexedDB blob cannot be migrated automatically.

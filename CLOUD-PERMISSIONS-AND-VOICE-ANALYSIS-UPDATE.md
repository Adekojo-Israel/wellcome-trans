WELLCOME TRANS — CLOUD PERMISSIONS AND VOICE ANALYSIS FEEDBACK

WHAT THIS UPDATE CHANGES
1. Adds explicit authenticated table grants for products and stock_movements. Existing RLS policies remain responsible for business membership. This addresses the reported PostgreSQL 42501 table-permission error if missing GRANT privileges were its cause.
2. Adds a dedicated SQL repair script: supabase/fix-inventory-permissions.sql.
3. The voice activity Analyze button now shows an immediate local activity review, a visible completion state, and the AI result when available. It no longer relies only on a chat message appearing elsewhere.
4. The analysis panel clearly says that review is not the same as saving records.

NEXT ACTION — DO THIS FIRST
Open the EXISTING Supabase project SQL Editor and run the complete contents of:
supabase/fix-inventory-permissions.sql

The script is safe to rerun. It does NOT recreate tables, delete data, or change RLS policies. Check that the five verification columns at the bottom all return true.

THEN
Replace the current project files with this ZIP and test Inventory. If the 42501 error remains after all five checks return true, send the new exact error; it will then be a separate RLS/policy or schema issue.

VALIDATION
JavaScript syntax and ZIP integrity were checked. No live Supabase or browser test was performed. Cloud sync is not claimed as verified until tested in the existing signed-in workspace.

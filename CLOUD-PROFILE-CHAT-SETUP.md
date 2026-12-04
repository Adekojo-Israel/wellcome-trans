# Historical WELLCOME cloud profile and AI history setup note

This document is retained for project history. **Do not follow its old migration instructions against the current shared Supabase project.**

The historical migration `supabase/migrations/20261115_cloud_profiles_and_assistant_chats.sql` refers to the plural Storage bucket `wellcome-profile-images`. The owner has verified that the existing shared project uses `wellcome-profile-image` (singular). The current TRANS client now uses the singular bucket.

The current release requires no database migration, bucket creation, RLS change or SQL execution. Keep the existing `wellcome_profiles` and `assistant_chats` data and the existing shared Supabase project.

The app stores profile details in `wellcome_profiles`, AI chat history in `assistant_chats`, and profile images in the existing private profile-image bucket. Real cross-device profile image behaviour still requires an authenticated live check after deployment.

For current deployment steps, use `DEPLOY-TRANS-NETLIFY-NOTES.txt`.

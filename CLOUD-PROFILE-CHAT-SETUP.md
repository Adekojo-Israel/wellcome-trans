# WELLCOME cloud profile and AI history setup

This update adds cross-device storage for workspace profile details and AI conversation history. It also makes the existing cloud copy authoritative for records with matching IDs; device-only records are still imported during first sync.

## Required one-time Supabase migration

1. Open the WELLCOME project in Supabase.
2. Open **SQL Editor** and create a new query.
3. Copy the complete contents of `supabase/migrations/20261115_cloud_profiles_and_assistant_chats.sql` into the query.
4. Run it once and confirm Supabase reports success.
5. Reload WELLCOME and sign in with the same account.

The migration creates:
- `wellcome_profiles` for owner name and private profile-image path;
- `assistant_chats` for per-user, per-business conversation history;
- the private `wellcome-profile-images` Storage bucket and access policy.

The migration uses the existing `businesses`, `business_memberships`, and `is_business_member()` objects from the WELLCOME database foundation. It does not create a new business or change Gemini configuration.

## What syncs after the migration

- Business name and currency are read from and saved to `businesses`.
- Owner name and profile-image path are stored in `wellcome_profiles`.
- Profile images are uploaded to private Supabase Storage and opened using signed URLs.
- AI chat titles, messages, and original creation order are stored in `assistant_chats`.
- Customers, orders, payments, and expenses continue using their existing cloud tables.

## Verification still required

Test with the same account on two separate devices/browsers:
1. Save a business name, owner name, and profile picture on device A.
2. Create and rename an AI conversation on device A.
3. Sign into the same account on device B.
4. Confirm the profile, business name, and conversation history load.
5. Add one test customer/order/payment/expense and confirm it appears on both devices after reload.

Do not treat this migration as applied until it has been run successfully in the Supabase SQL Editor. Real cross-device sync also requires a successful signed-in test.

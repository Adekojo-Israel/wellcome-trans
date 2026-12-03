# Connect WELLCOME authentication

1. In Supabase, open Project Settings → API Keys (or API).
2. Copy the Project URL and the **Publishable key** (`sb_publishable_...`).
3. Confirm `scripts/supabase-config.js` contains the WELLCOME Project URL and Publishable key. Only these public client values belong in this file.
4. Run WELLCOME through a local web server with internet access. Do not open the HTML as a `file://` URL.
5. In Supabase → Authentication → URL Configuration, set the local **Site URL** to the origin shown in the browser address bar. For this current SPCK preview, that is `http://localhost:7700`.
6. Add `http://localhost:7700/**` to **Redirect URLs**. The app sends `emailRedirectTo: window.location.origin`; this must match an allowed redirect.
7. Create an account. If email confirmation is enabled, open the newest confirmation email on the same device where the local WELLCOME server is running. `localhost` is device-specific.
8. On the login screen, enter the registration email and use **Resend confirmation email** if the message did not arrive. Supabase rate limits still apply; wait if it reports a rate-limit error.
9. After confirmation, sign in. On first sign-in, WELLCOME asks for a business name and creates a `businesses` row. The SQL trigger creates its owner membership.

Never put a database password, `service_role` key, or secret key in browser JavaScript, SPCK files, GitHub, or a public repository. Payment provider secrets and AI provider keys must be held by a trusted server or Supabase Edge Function.

## Current implementation boundary

Supabase Auth and business workspace creation are connected. Orders, payments, and expenses are **still stored locally in this browser**; they are not yet synced to Supabase. This build namespaces local records by business on the same device to prevent different signed-in businesses from sharing the same local demo records. The next milestone must replace those local reads/writes with authenticated Supabase database operations and test RLS before describing the app as cloud-synced.

## When WELLCOME is deployed later

Replace the local Site URL with the deployed WELLCOME origin and add that deployed origin to Redirect URLs. Do not use the Supabase project URL as the website URL; it is the backend endpoint, not the frontend.

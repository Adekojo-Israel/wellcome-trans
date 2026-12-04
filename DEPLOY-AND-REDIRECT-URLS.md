# WELLCOME TRANS — Existing deployment and Auth redirects

This project is already connected to its TRANS deployment. Use the existing destination; do not create a new site.

- GitHub repository: https://github.com/Adekojo-Israel/wellcome-trans
- Netlify site: https://wellcome-trans.netlify.app/
- Supabase `siteUrl` in `scripts/supabase-config.js`: already set to the TRANS URL.

## Release steps

1. Replace the files in the existing GitHub repository with the reviewed project source.
2. Commit and push to the branch connected to the existing Netlify site.
3. Wait for the existing Netlify deployment to complete.
4. Confirm the site URL remains `https://wellcome-trans.netlify.app/`.
5. In Supabase Auth URL Configuration, confirm this URL and `https://wellcome-trans.netlify.app/**` are allowed. Keep the Original WELLCOME and WELLCOME HYBRID redirect entries; do not remove them.
6. Test sign-in, password reset and sign-out on the deployed TRANS site.

Do not run SQL migrations, change RLS policies, create buckets or replace the shared Supabase project for this source deployment.

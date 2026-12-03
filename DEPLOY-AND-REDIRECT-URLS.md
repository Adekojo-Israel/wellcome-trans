# Deploy WELLCOME and fix email links (SPCK-friendly)

1. Deploy the `source` folder as a static site (Netlify Drop, Cloudflare Pages, Vercel or GitHub Pages). You get a free address such as `https://your-site.netlify.app/` — no domain needed.
2. Open that address once to confirm the login page loads.
3. Supabase dashboard → Authentication → URL Configuration:
   - Site URL: your live address (with the trailing `/`).
   - Redirect URLs: add the same address, plus the same address followed by `**` (for example `https://your-site.netlify.app/**`). Remove any `localhost` entries you do not use.
4. In `source/scripts/supabase-config.js` set `siteUrl: 'https://your-site.netlify.app/'` and redeploy. Email links then always return to the live site, even if someone signs up from SPCK or a preview.
5. Test: sign up with a fresh Gmail → tap the link in the Gmail app → you should land on the live site and be signed in. If Gmail opens its in-app browser, use the ⋮ menu → "Open in Chrome" once, then use "Add to Home screen" so the app always opens from the live address.
6. Use the Gmail SMTP/custom-SMTP note in `EMAIL-OTP-SETUP.md` if confirmation emails land in spam.

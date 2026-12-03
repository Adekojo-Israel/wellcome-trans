# v0.32 changelog
- Download file / Open with another app now use one "Welcome Evidence" PDF: WELLCOME EVIDENCE header, document details and document history first, then the original document (PDF/images merged in).
- Open with another app shares only that PDF. The PDF is built in the background when the ⋮ menu opens so the phone share sheet opens straight from the tap; if the device blocks it, a "Your PDF is ready" dialog offers Open with another app / Open in new tab / Save PDF.
- PDF builder library loads from three CDNs in turn and is preloaded after the app loads; clear fallback messages if all fail.
- Evidence page notice text updated (cloud-synchronised records, separate from UGREEN NAS).
- Sign out (Settings and new sidebar button) asks "Do you really want to log out?" first.
- UI polish: hover/press feedback, view and dialog animations, busy indicator while PDFs are prepared, focus rings, reduced-motion support.

## v0.33
- "Preparing your Welcome Evidence PDF…" indicator no longer sticks after a download finishes (race fixed, 30 s safety timeout).
- Settings: "Getting started" (guided tour + quick-start cards) moved to the top of Settings.
- Top bar with the ☰ menu button stays pinned while scrolling (overflow-x:hidden on html/body was breaking sticky; replaced with overflow-x:clip).
- New `siteUrl` option in supabase-config.js: email confirmation / password-reset links return to the live site. See DEPLOY-AND-REDIRECT-URLS.md.
- v0.34: dashboard figures count up; staggered card entrance (scripts/motion.js); respects reduced-motion.

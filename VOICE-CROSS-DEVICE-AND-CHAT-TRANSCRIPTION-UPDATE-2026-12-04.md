# Voice cross-device and AI chat update — 4 December 2026

## Changes
- Added a read-only `loadCollection('voice_notes')` method to the existing Supabase cloud client. It reads the existing `wellcome_workspace_records` collection and does not alter tables, policies, buckets, or storage paths.
- Voice-note metadata is written to Supabase before the larger audio upload begins, so other devices can see the note while audio backup continues. The app then updates the cloud record with the audio storage path after upload succeeds.
- While the AI Assistant page is open, the app refreshes voice-note metadata every five seconds while the tab is visible. It also refreshes when the tab becomes visible and when the user opens the Assistant page. Cloud records win for matching IDs; local notes marked as pending remain available until they sync.
- Extracted voice-history markup into a reusable renderer so refreshed notes update the saved-note list without re-rendering the whole page or destroying text the user is typing.
- Fixed AI chat voice transcription: after cloud transcription completes, the transcript is written into the existing message composer and the view is no longer re-rendered immediately afterward, which previously removed the populated input.
- Added a microphone permission-state check. If the browser reports the site permission is blocked, WELLCOME gives a clear site-settings instruction instead of making another recording attempt. Browser permission persistence remains controlled by the browser and operating system.
- Refined recording status, timer, and controls layout for desktop and mobile. AI chat voice controls now sit in a separate toolbar row beneath the message field.
- Replaced voice-related developer/provider error text shown to users with plain-language messages; technical details remain in the browser console for diagnosis.

## Scope and safety
- No Supabase schema, RLS, Storage bucket, or policy changes.
- No changes to Original WELLCOME or WELLCOME HYBRID source.
- No deployment performed.

## Verification
- JavaScript syntax checks passed.
- Automated project tests passed after this update.
- Live two-device timing, microphone permission persistence, and live speech transcription still require testing in the user's actual browsers and Supabase environment.

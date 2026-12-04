# WELLCOME TRANS — Voice Notes Implementation (4 Dec 2026)

## Added in this update
- Visible Voice Notes panel inside AI Assistant.
- Microphone recording using MediaRecorder, with permission/error handling.
- Recording timer, stop control and audio playback.
- On-device speech recognition when supported by the browser.
- Authenticated Supabase `smart-function` cloud transcription fallback using Gemini, then Groq Whisper.
- Editable transcript and AI analysis prompt that asks WELLCOME AI to split multiple activities and classify each destination without inventing missing details.
- Transcript remains in the panel while the AI conversation rerenders.

## Important limits / remaining work
- The voice analysis currently produces a review in the AI conversation; it does not yet create customer, order, payment, expense, evidence or inventory records automatically.
- The agreed hybrid confidence rules and confirmation-based record creation still need the record-routing/save layer.
- Cloud transcription requires redeploying the existing `smart-function` Edge Function and existing Gemini/Groq secrets. Browser speech recognition can work without that cloud fallback where supported.
- Browser microphone use requires HTTPS (the existing Netlify site is HTTPS) and microphone permission.
- No live browser microphone test or live Edge Function test has been run in this environment.

## Final voice-evidence update
- Business-activity recordings now preserve the original audio blob in IndexedDB immediately after recording, alongside the transcript metadata.
- When the authenticated business workspace is available, audio uploads to the existing private `wellcome-evidence` bucket under a business-scoped `voice-notes` path; only the private path and metadata are stored in `wellcome_workspace_records`.
- Saved voice-note history includes a load-recording action and native accessible audio controls; the user explicitly presses play after the authenticated download completes. Playback downloads from private Storage using the authenticated Supabase client, or uses the local IndexedDB copy when offline.
- Existing local recordings are migrated to private cloud Storage during workspace hydration when their IndexedDB blobs remain available.
- If transcription fails but audio exists, the audio-only note is still retained and can be played; the UI clearly states that transcription is unavailable.
- Chat voice questions remain transient and are not stored as business activity recordings.
- Live Supabase Storage policy and browser playback tests remain required before deployment. The implementation reuses the existing evidence bucket and its business-folder policy; no shared database tables or Original/HYBRID application source is modified.

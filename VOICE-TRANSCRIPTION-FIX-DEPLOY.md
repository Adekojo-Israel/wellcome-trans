# WELLCOME TRANS — Voice transcription fix

This update fixes the client-side transcription flow for both voice experiences.

## What changed
- If browser speech recognition is unavailable or returns no words, the app now sends the recorded audio to the authenticated `smart-function` Edge Function.
- The audio MIME type is normalized before sending.
- Transcription failures are displayed to the user instead of being silently swallowed.
- In voice chat, recognised words appear in the normal AI message input. The user can review/edit and press Send; the app no longer submits an empty question automatically.
- During live browser recognition, the chat input is updated as words arrive.

## Required deployment step
The ZIP includes `supabase/functions/smart-function/index.ts` with the `transcribe_audio` action. The deployed Supabase Edge Function must be updated to this version; updating the website alone cannot add server-side speech-to-text to an already-deployed Edge Function.

From the project root, deploy the existing function to the existing Supabase project:

```bash
supabase functions deploy smart-function
```

The function needs at least one configured transcription provider secret:
- `GEMINI_API_KEY` (primary), or
- `GROQ_API_KEY` (Whisper fallback).

Do not put either secret in browser JavaScript or commit it to GitHub. Configure secrets in the Supabase project.

## Verification boundary
- JavaScript syntax and ZIP integrity should be checked before deployment.
- A real microphone/transcription test still requires deployment and a signed-in browser session. This package does not claim that live transcription has already been tested.


## 2026-12-04 voice capture stability patch

- Recording state is held outside the rendered page and restored after workspace re-renders. Repeated Start clicks are ignored while microphone permission is pending, recording is active, or finalisation is running.
- Live speech recognition writes into the current transcript control after a render, rather than an element that may have been replaced.
- Voice audio uploads use a unique immutable Storage object path with `upsert: false`. This avoids requiring Storage UPDATE/SELECT permissions merely to create a new voice recording.
- Voice-note metadata sync is attempted independently of audio upload, so an audio Storage error does not prevent the transcript/metadata sync attempt.
- Audio upload/download errors now include available Supabase error code/status details.
- A workspace-wide `play` listener pauses every other audio element when any saved recording starts, regardless of whether its Blob came from IndexedDB or Supabase Storage.

Verification performed on this source archive: JavaScript syntax checks passed; all 16 Node tests passed. Live microphone permission, authenticated Supabase Storage upload/download, and second-device playback were not available in this static verification and still require a browser test after deployment.

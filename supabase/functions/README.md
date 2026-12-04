# WELLCOME AI Edge Function

The browser calls the authenticated Supabase Edge Function named `smart-function`.

## Providers

- **Gemini** is the primary provider (`GEMINI_API_KEY`).
- **Groq** is the automatic server-side backup (`GROQ_API_KEY`). The backup is attempted when Gemini errors, is rate-limited, or exhausts quota.
- If both providers are unavailable, the browser switches to WELLCOME's local business-aware assistant. It can calculate and explain recorded orders, customers, payments, expenses and evidence without another AI request. It does not pretend to know inventory quantities because the current app has no stock ledger.

## Deploy

From the project root, with the Supabase CLI linked to the correct WELLCOME project:

```bash
supabase secrets set GEMINI_API_KEY=your_gemini_key GROQ_API_KEY=your_groq_key
supabase functions deploy smart-function
```

If the Gemini key is already set in the project's Supabase secrets, do not replace it; set only `GROQ_API_KEY` and deploy the function:

```bash
supabase secrets set GROQ_API_KEY=your_groq_key
supabase functions deploy smart-function
```

The function uses Supabase's `SUPABASE_URL` and `SUPABASE_ANON_KEY` runtime environment variables and verifies the caller's bearer token with Supabase Auth. It does not expose provider keys to the browser and does not use a service-role key.

## Important

The Edge Function source is included in this ZIP, but it does not become active in the hosted app until deployed to the correct Supabase project. A Groq API key is required to enable the second hosted model. Without it, the local business-aware fallback still works for supported data questions. Never put provider keys in `scripts/` or other browser-delivered files.

## Voice-note transcription

The AI Assistant includes a browser-recorded voice-note workflow. It first uses browser speech recognition when available. If the browser cannot produce a transcript, the authenticated `smart-function` Edge Function accepts `action: "transcribe_audio"` and uses `GEMINI_API_KEY` for Gemini audio transcription, with `GROQ_API_KEY` / Whisper as fallback. Keep recordings short (under 7 MB). After changing `supabase/functions/smart-function/index.ts`, redeploy the existing function:

```sh
supabase functions deploy smart-function
```

No new Edge Function or separate Supabase project is required.

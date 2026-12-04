# WELLCOME TRANS — Voice-first AI Assistant UX update (2026-12-04)

This update is based on the existing WELLCOME TRANS project and preserves its current app, Supabase, Firebase, Netlify and Kiro project files.

## Implemented in this update

- Business activity recording is now the first and most prominent feature in AI Assistant.
- Start Recording is hidden and Stop Recording is shown immediately when recording is initiated; failed microphone permission requests restore the Start control.
- Business activity voice capture remains separate from Ask WELLCOME by voice.
- Ask-by-voice has its own microphone and stop controls beside the chat composer. Its transcript is submitted as a normal chat question.
- Voice note history is saved locally within the active business-scoped browser storage and can be deleted one note at a time.
- Chat history remains a dropdown, with a clearer chevron and placement below the AI intro.
- A deterministic local keyword classifier identifies likely customer, order, payment, expense, evidence, restock, sale and stock-adjustment activity categories when AI providers are unavailable or quota-limited. It extracts only obvious currency amounts, quantities and matching existing customer names; it does not invent missing values.

## Important limitations — not represented as completed

- The local classifier creates a review summary; it does not yet create customer/order/payment/expense/product records automatically.
- AI-proposed activities still require a human review. Confirmation-based creation and routing into the actual business sections remain a separate implementation task.
- Voice history is currently local to the browser and business scope; it is not yet synchronized across devices through Supabase.
- Real microphone, device speech recognition, cloud transcription and authenticated browser tests have not been performed in this environment.
- The existing `smart-function` source contains the `transcribe_audio` action. The deployed Supabase Edge Function must be updated only if the live deployment does not already contain that action.

## Verification performed

- `node --check scripts/app.js` passed.
- ZIP integrity check passed.
- Static checks confirmed the primary activity recorder is first, Start/Stop visibility toggles are present, the separate voice-question controls exist, voice history deletion is wired, business-scoped local history is used, and the deterministic local fallback is present.

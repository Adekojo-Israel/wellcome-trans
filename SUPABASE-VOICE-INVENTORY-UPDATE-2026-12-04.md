WELLCOME TRANS — SUPABASE, INVENTORY COPY & CHAT VOICE FEEDBACK UPDATE

Changes in this update:
- AI chat voice capture now shows a visible recording dot, recording status and elapsed timer while the microphone is active.
- The chat recording status remains visible on narrow/mobile layouts.
- The status changes to processing/transcribing while the audio is being finalised.
- Inventory page guidance now explains that products and stock movements belong to the shared workspace, and the empty state provides a direct Add product action.

Preserved:
- Existing Supabase project configuration and cloud sync implementation.
- Existing inventory table queries and stock movement RPC.
- Existing application features, Kiro steering files and deployment configuration.

Important cloud-persistence status:
This update does NOT by itself make every locally stored auxiliary record cloud-persistent.
The current cloud-sync module explicitly synchronises customers, orders, payments and expenses; inventory separately reads/writes products and stock_movements; evidence files use Supabase Storage and metadata; AI chat history uses assistant_chats.
Saved voice-note history and auxiliary local collections such as customer credits, refunds and some event histories are still stored locally in this codebase. A complete all-data Supabase migration needs explicit table/schema and read/write mapping for those records; this ZIP does not pretend that work is already done.

Validation:
- ZIP integrity checked.
- Node syntax checks passed for scripts/app.js and scripts/inventory.js.
- No live browser, microphone, or Supabase integration test was performed.

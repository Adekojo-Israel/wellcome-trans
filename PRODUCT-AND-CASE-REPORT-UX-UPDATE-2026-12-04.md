# Product and case report UX update — 4 December 2026

- Replaced the browser-native duplicate-product confirmation with a branded, accessible dialog that explains the existing-product and separate-product choices.
- Successful product creation now reports “Product created successfully” and includes opening stock when entered. Existing-product restocks report the exact quantity added and identify the product.
- Transaction case reports now open as a formatted, responsive HTML report in a browser tab, with a Print / Save as PDF action and optional JSON data download. If pop-ups are blocked, a formatted HTML report is downloaded instead.
- The report preserves the finance engine's existing findings, scope and limitations; it does not claim independent bank verification or document authentication.

No Supabase schema, RLS policy, shared application source, or deployment configuration was changed.

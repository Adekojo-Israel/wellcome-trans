# WELLCOME v0.27 — Monthly Intelligence & Evidence Network

## Included
- Reworked Finance & Reconciliation into a monthly business overview inspired by the supplied report: recorded money received, expenses, net cash movement and outstanding balances.
- Added a six-month SVG line chart comparing recorded payments and expenses, category spending bars, workspace activity counts, recent money movement and monthly breakdown.
- Added an SVG evidence relationship network showing business transaction records connected to their supporting evidence, while retaining the detailed record list and evidence actions.
- Added in-memory caching of original evidence blobs after preview retrieval so subsequent share/open actions do not need to fetch the same file again.
- Added responsive and dark-theme-aware styling for the new analytics and network views.

## Data integrity notes
- Charts use recorded WELLCOME business entries only. No historical values are invented to fill gaps.
- A month with no matching records displays zero recorded activity; it does not prove no real-world activity occurred.
- Net cash movement is not audited profit or a bank balance. WELLCOME does not independently verify bank/payment activity.
- Evidence links represent user-confirmed record connections, not automatic proof of authenticity.

## Validation performed
- JavaScript syntax checked with Node.js for all application scripts.
- ZIP archive integrity checked after packaging.
- No live Android device/browser test or live Supabase end-to-end test was performed in this build environment.

# WELLCOME v0.26 — Business Evidence Graph

## Added
- Business Evidence Map connecting existing orders, payments and expenses to documents explicitly linked to those records.
- Loads saved local extraction results from the business-scoped `evidence_extractions` table.
- Suggests possible matches for unlinked invoices, purchase orders, receipts and expense receipts using extracted amount and party-name signals.
- Requires a user to review and confirm each suggested connection; no automatic linking.
- Allows an existing evidence document to be connected to an order, payment or expense.
- Adds a narrowly scoped RLS migration granting update access only to `link_type` and `link_id` for business members.

## Matching limits
- Matching is deterministic and heuristic, not generative AI. Amount and party-name matches are suggestions only.
- Contracts are not automatically matched to customers in this version.
- A receipt linked to a payment is evidence attached to a business record; it does not prove that funds settled or were independently verified.
- The map displays records and links already stored in WELLCOME. It does not inspect bank accounts or payment gateways.

## Validation
- JavaScript syntax and archive integrity checked after packaging. Live Supabase RLS update, Android rendering and user-confirmed match workflow require runtime testing.

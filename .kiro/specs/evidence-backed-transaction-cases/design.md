# Design: Evidence-backed transaction case reports

## Architecture
- Keep deterministic case assembly in `scripts/finance-intelligence.js`, exposed through the existing `WELLCOME_FINANCE_INTELLIGENCE` namespace.
- Keep the user action and download interaction in `scripts/app.js` Finance & Reconciliation view.
- Reuse the existing workspace state arrays: `orders`, `payments`, `expenses`, and `evidence`.
- Do not add a network request, database write, schema migration, or AI-generated conclusion.

## Report shape
`WELLCOME_TRANSACTION_CASE` version 1 contains:
- generation timestamp and explicit scope;
- subject record summary;
- directly related order and payment summaries where relevant;
- explicitly linked evidence metadata and extracted amount when available;
- conservative review findings;
- fixed `REVIEW_REQUIRED` decision;
- explicit limitations.

## Matching and safety rules
- Relationships are included only when existing IDs link the records.
- Evidence is included only when `linkType` and `linkId` match the subject or directly related payment of an order.
- Missing evidence is not interpreted as proof that a transaction did not occur.
- No fraud score or automatic financial action is produced.

## Verification
- Unit tests cover supported types, missing records, evidence gaps, unallocated payments, report limitations and read-only deterministic output.
- Run all existing source-level test suites after implementation.

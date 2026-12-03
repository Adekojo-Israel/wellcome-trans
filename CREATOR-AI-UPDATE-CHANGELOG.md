# Creator AI Winter Challenge — WELLCOME financial intelligence update

## Reconciliation review improvements
- Extracted CSV parsing and reconciliation logic into `scripts/finance-intelligence.js`, loaded before the main application.
- Validates calendar dates and monetary amounts; invalid rows are reported with source row numbers instead of silently becoming zero-value transactions.
- Supports quoted CSV fields, escaped quotes, UTF-8 BOM, comma/semicolon/tab delimiters, Amount + Type/Direction, and Debit/Credit columns.
- Allocates a workspace record to at most one statement row per review. Equally close candidates are marked ambiguous rather than arbitrarily selected.
- Separates possible matches, ambiguous rows, possible duplicate rows and unmatched rows.
- Adds a downloadable reconciliation review CSV. Exported values are CSV-escaped and formula-prefixed values are neutralised.
- CSV review remains read-only and session-local. It does not create or modify payment/expense records, persist statement contents, or verify bank settlement.

## Expense intelligence improvements
- Expense anomaly checks now sort by transaction date rather than array insertion order.
- Uses the median of at least three earlier category expenses as the baseline, then flags a latest expense that is at least twice the baseline and at least ₦5,000 higher.
- Signals are review prompts, not fraud determinations.

- Added transparent financial-health indicators for collection rate, unlinked payments, expected evidence coverage and outstanding customer balances. Evidence coverage excludes cancelled orders and reversed payments; these are operational indicators, not a synthetic credit score.

## Trust and interface corrections
- Updated the AI-chat sync failure message so it no longer incorrectly claims chat history is necessarily local.
- Changed the top-bar label from `DEMO WORKSPACE` to `BUSINESS WORKSPACE`.
- Clarified the README distinction between historical browser-local record history and the later server-side audit event table.

## Verification
- `node --check` passed for the main application and financial intelligence module.
- Regression tests cover quoted fields, BOM handling, date/amount validation, semicolon delimiter, debit/credit columns, duplicate handling, one-to-one allocation, ambiguous matches, and chronological median-based expense signals.
- Existing project source validation passed.
- No live bank integration, live Supabase migration execution, AI-provider request, or full interactive browser/device test is claimed by this package validation.

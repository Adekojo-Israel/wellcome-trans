# Feature: Evidence-backed transaction case reports

## Purpose
Help a small-business owner investigate a recorded payment or expense by assembling its directly related workspace records and linked evidence into a portable, review-only case report.

## User stories and acceptance criteria

### 1. Generate a case report
As a business owner, I want to generate a case report from a recent payment or expense so that I can review the available information in one place.
- The Finance & Reconciliation view exposes a report action for each displayed recent payment and expense.
- The action creates a downloadable JSON report for the selected record.
- The report identifies its schema version, generation time, subject type, subject identifier, amount, date, reference and status where available.
- A missing or invalid record produces a clear error and no download.

### 2. Connect related records and evidence
As a business owner, I want the report to include related records and explicitly linked evidence.
- A payment report includes its linked order when one exists and split-payment parent/child relationships where available.
- An expense report includes only evidence explicitly linked to that expense.
- An order report includes its linked payments and evidence linked to the order or those payments.
- The report does not create inferred links or claim that matching amounts prove a relationship.

### 3. Explain review findings conservatively
As a business owner, I want missing links and record conditions identified without being told that fraud occurred.
- Missing expected evidence is a review finding, not proof of non-payment.
- An unallocated payment is flagged for review, not automatically treated as invalid.
- Reversed records are identified as reversed workspace records.
- Every report includes scope and limitations stating that bank/provider verification and document authentication were not performed.
- The report decision remains `REVIEW_REQUIRED`; it never automatically approves, rejects, reverses or posts a transaction.

## Safety and privacy
- Report generation is read-only and does not mutate workspace state.
- Only data already present in the current business workspace is included.
- Do not include authentication tokens, API keys, or unrelated customer records.

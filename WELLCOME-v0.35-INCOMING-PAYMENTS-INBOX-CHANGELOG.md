# WELLCOME v0.35 — Incoming Payments Inbox

## Added
- Added an **Add incoming payment** workflow for PalmPay, OPay, bank transfers, cash deposits, POS, cash and other sources.
- Incoming payments can be recorded before the sender or customer is known.
- Captured payments remain unallocated and do not change customer debt or order status until a user matches them.
- Added a **Match payment** action to unallocated payment rows.
- Payments can be matched to a saved customer without allocating them to an order, or directly to an outstanding order.
- Matching to an order updates the order's received amount and paid/partially-paid status using existing payment calculations.
- Captures transaction references and prevents adding a duplicate active reference for the same payment source.
- Payment source, sender/customer, reference, amount and transaction date use the existing payments record and existing Supabase sync fields; no database schema migration is required.
- Payment capture and matching actions are added to payment event history.

## Safety and scope
- This is manual payment capture. It does not connect to, monitor, or verify a PalmPay/OPay/bank account.
- A recorded incoming payment is a business-entered record, not independent proof that funds settled.
- No customer balance changes until the user confirms an allocation to an order.
- This first version supports one incoming payment matched to one order when the payment amount does not exceed that order's outstanding balance. Split allocations across multiple orders and automatic provider webhooks are not included.
- Customer-only matching identifies the payer but leaves the payment unallocated to an order.

## Compatibility
- Reuses the existing `payments` table and existing payment/order calculations.
- Existing payment records and the original **Record payment** workflow remain available.
- No SQL migration is required for this version.

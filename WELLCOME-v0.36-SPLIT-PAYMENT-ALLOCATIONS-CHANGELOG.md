# WELLCOME v0.36 — Split incoming payment allocations

## Added
- An incoming payment can now be split across up to six outstanding customer orders in one allocation action.
- Each allocation is stored as a child payment linked to the original incoming transaction and the selected order/customer.
- The original receipt remains visible as a parent transaction with total allocated and remaining unallocated amounts.
- Remaining amounts can be allocated in a later split action without creating another incoming receipt.
- Allocation amounts are validated against the remaining original receipt and each selected order's current outstanding balance.
- Duplicate order selections within one split are rejected.
- Payment history records the original split event and each individual allocation, including amount, customer, order, timestamp and available signed-in user's email as actor.
- Reversing the original split parent reverses its active child allocations and recalculates affected order balances while retaining history.
- Financial totals exclude the split parent and count the child allocations, preventing double-counting the original receipt.

## Boundaries
- This is manual allocation of a manually recorded incoming payment. It does not connect to PalmPay, OPay or a bank.
- Split allocations currently target outstanding orders; customer identity is derived from the selected order.
- Up to six orders can be allocated per action. A remaining amount can be split again.
- Browser interaction and live Supabase cross-device sync for this new flow still require user-side verification. The automated source/regression checks do not prove those live behaviours.
- The existing manual AI fallback is unchanged in this version. It remains a limited local, rules-based assistant, not a replacement general-purpose language model.

# WELLCOME TRANS — Product Steering

## Product name

**WELLCOME TRANS**

The product was originally developed as WELLCOME HYBRID for the Kiroween 2026 competition.
The name used throughout all user-facing surfaces, documentation and future development is
**WELLCOME TRANS**.

---

## Purpose

WELLCOME TRANS is a business evidence-intelligence workspace for small businesses. It
connects customer records, orders, payments, expenses and supporting documents in one place,
and provides business-aware decision support through a hybrid AI assistant that can reason
from the business's own records.

The word "TRANS" reflects the product's core focus on **transactions** — capturing, linking,
reconciling and understanding the financial transactions that define a small business's
day-to-day operation.

---

## The problem it solves

Small businesses in Nigeria and similar markets typically manage their customer records,
orders, payments, expenses and receipts across disconnected tools: paper notebooks, shared
spreadsheets, messaging apps and separate banking apps. The consequences are concrete:

- Payments arrive from PalmPay, OPay, bank transfers or cash without an attached customer
  identity or order reference.
- Invoices, receipts and purchase orders exist as scattered files with no connection to the
  transaction they support.
- Outstanding balances are hard to track because payment records and order records live in
  different places.
- Reviewing whether money received matches money expected requires manual comparison of
  bank statements against handwritten notes or spreadsheets.
- Getting an answer to a simple business question ("Who owes me money?", "How much did I
  spend on transport this quarter?") requires pulling together information from multiple
  sources.

WELLCOME TRANS addresses all of these problems without requiring a new bank account, a
complex accounting system or a standing internet connection.

---

## Target users

**Primary:** Small-business owners and operators in Nigeria managing physical or
service-based businesses — clothing stores, food vendors, freelance professionals, logistics
operators, service contractors and similar.

**Secondary:** Staff members who record payments, expenses and customer activity on behalf of
the business owner.

**Operating context:**
- Primarily mobile and low-bandwidth environments.
- Mixed-connectivity: online when synchronising, offline when recording.
- Currency defaults to Nigerian naira (NGN). Multi-currency records are stored but the UI
  defaults to NGN throughout.
- Users are not assumed to be accountants or technically sophisticated.

---

## Core business problems and how the product addresses them

### 1. Capturing incoming money before the sender is known

The Payments inbox allows a payment to be recorded as soon as it arrives — from PalmPay,
OPay, bank transfer, cash, POS or any other source — without knowing immediately which
customer sent it or which order it settles. The payment sits in the inbox until the user
matches it to a customer or order. Matching updates the linked order's balance; the payment
remains unallocated until the user confirms the match.

### 2. Allocating one receipt across multiple orders

A single incoming payment can be split across up to six outstanding orders in one action.
Each allocation is stored as a child payment linked to both the original receipt and the
target order. The original receipt remains visible as the parent record. Remaining unallocated
amounts can be split again later.

### 3. Connecting documents to transactions

Every order, payment and expense can have one or more supporting documents attached. The
Evidence centre stores files in private Supabase cloud storage, links them to the specific
business record they support, and flags records that are missing expected documentation.
Local OCR (PDF.js + Tesseract.js) extracts text from uploaded PDFs and images on-device.
An AI-assisted field extraction pass via the `smart-function` Edge Function can follow to
improve structured field extraction from raw OCR text.

### 4. Reviewing a bank statement against workspace records

The Finance & Reconciliation view accepts a CSV export from any bank and compares it
one-to-one against workspace payment and expense records. Possible matches are suggested
(not applied). Duplicates and ambiguous rows are flagged separately. The review is read-only;
no records are changed automatically.

### 5. Getting business-aware AI answers

The AI assistant answers questions from the signed-in business's own records. The inference
chain is: Firebase AI Logic (`PREFER_ON_DEVICE` → Firebase cloud) → Supabase Edge Function
(`smart-function`, Gemini 2.5 Flash → Groq Llama-3.3-70B) → local manual fallback from
in-memory state. The manual fallback always discloses what information is and is not
available in the workspace.

### 6. Keeping records available across devices

Customer records, orders, payments, expenses, inventory products and stock movements, evidence metadata/files, business profile and AI conversation history use Supabase cloud storage. Auxiliary collections (credits, refunds, event histories, voice-note metadata and workspace settings) use the additive `wellcome_workspace_records` table. Device-local copies are caches/offline recovery sources; local-only records must be migrated rather than silently discarded. Voice recordings are stored as private audio objects in the existing `wellcome-evidence` bucket, while the transcript and storage metadata are stored with the voice-note record. Cloud persistence must be tested for each category before being described as complete.

---

## What WELLCOME TRANS explicitly does not do

These boundaries are stated in the existing application and must be preserved in all future
development. No feature may be described, implied or promised to do any of the following
without it being independently verified:

- **Bank connectivity.** There is no live connection to PalmPay, OPay, GTBank, or any other
  financial provider. All payment records are manually entered by the user.
- **Document authentication.** OCR extraction and AI-assisted field review do not establish
  that a document is genuine, unaltered or legally valid.
- **Payment settlement confirmation.** A recorded payment is a business-entered record. It
  does not confirm that funds have cleared in a bank account.
- **Accounting advice.** Net cash movement figures and financial indicators in the Finance
  view are descriptive summaries of recorded data, not audited accounts, profit calculations
  or financial advice.
- **Inventory verification.** WELLCOME TRANS now includes a product catalogue and stock-movement ledger. Stock figures are business-entered records, not independently verified physical counts. The app must distinguish recorded stock from physically verified stock and must not imply that stock is automatically reconciled with suppliers, sales channels or point-of-sale systems.
- **On-device AI on mobile.** On-device inference via Firebase AI Logic requires desktop
  Chrome 139+ with the Prompt API flags enabled. Mobile Chrome is not supported by the
  current implementation.
- **Offline fresh page loads.** There is no service worker or app-shell cache. The full
  application requires a network connection on first load.

---

## Final release scope (4 December 2026)

The current release is a stabilization and polish pass over the existing WELLCOME HYBRID
foundation, not a new feature phase. Preserve the approved voice-recording layout, shared
Supabase architecture, business evidence model, inventory ledger and finance disclosures.
The remaining work is deployment to the existing TRANS site, live smoke testing, demo
recording and submission.

---

## Product principles

1. **Records before AI.** The workspace must be useful for recording and reviewing business
   data even when AI features are unavailable.
2. **Disclose limitations.** Every AI response, financial signal and evidence check must
   state what it is and what it is not. Do not imply verification that has not occurred.
3. **User controls the match.** No payment, order link or reconciliation match is applied
   automatically. The user always confirms before data changes.
4. **Local data is never silently discarded.** For core business records, cloud values win
   on matching IDs and genuinely device-only records are imported. Voice-note history is a
   deliberate exception: the cloud list is authoritative so a note deleted on one device is
   not resurrected from another device's stale cache. Only explicitly pending local uploads
   are preserved for retry.
5. **Business isolation is absolute.** Every record is scoped to a business UUID enforced
   by Supabase Row Level Security. No query may read or write across business boundaries.

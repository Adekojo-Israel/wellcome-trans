# WELLCOME — Supabase setup

This folder contains the first database foundation for WELLCOME.

## What the schema provides

- `businesses`: business workspaces and their currency.
- `business_memberships`: owner/admin/staff membership model.
- `customers`: business-scoped customer records.
- `orders`: business-scoped orders with pending, partially paid, paid and cancelled states.
- `payments`: individual payment records, including optional order matching.
- `expenses`: business-scoped operating expenses.
- Row Level Security (RLS): authenticated users can only access records belonging to businesses they belong to.

## Setup

1. Create a Supabase project.
2. Open **SQL Editor** in the Supabase dashboard.
3. Open `schema.sql`, copy its complete contents and run it in the SQL Editor.
4. Confirm that the six tables appear in **Table Editor** and that RLS is enabled.
5. In **Project Settings → API**, copy the Project URL and publishable key for frontend configuration.

Never put a `service_role` key or secret key in browser JavaScript, SPCK files, GitHub, or a public repository. Payment provider secrets and AI provider keys must be held by a trusted server or Supabase Edge Function.

## Current implementation boundary

The current build connects Supabase Auth and creates/loads a business workspace. The Orders, Payments, Customers, and Expenses screens still use browser `localStorage`; their records are not synced to Supabase or across devices. Local records are namespaced by business on the current device. The next milestone is to replace those local reads/writes with authenticated database operations and verify RLS with two separate test accounts.

For production, add server-side validation and audit logging, verify payment webhooks, and test RLS with at least two separate user accounts before storing real customer or financial data.


## Cloud record sync migration

Run `migrations/20261114_cloud_record_sync.sql` in the Supabase SQL Editor before using the cloud-sync build. It adds transaction-date fields needed to preserve the dates entered in WELLCOME. The frontend then loads and merges business-scoped customers, orders, payments and expenses, and uses idempotent upserts for new/updated records. Local browser records are retained. Deletion propagation and evidence-file Storage sync are not included in this first integration step.


## WELLCOME TRANS Inventory (4 December 2026)

Apply `migrations/20261204_inventory_catalogue_and_stock_ledger.sql` in the Supabase SQL Editor before using cross-device inventory. It creates business-scoped `products` and append-only `stock_movements` tables, enables RLS, and exposes the authenticated `adjust_product_stock` RPC for locked stock updates. Existing tables and records are not altered. The browser module supports catalogue entry and manual opening/restock/sale/return/adjustment movements. Orders do not yet automatically decrement inventory; that integration remains a separate implementation task.

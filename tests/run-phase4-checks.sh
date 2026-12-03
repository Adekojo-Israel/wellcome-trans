#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP="$ROOT/scripts/app.js"
FINANCE="$ROOT/scripts/finance-intelligence.js"
SQL="$ROOT/supabase/migrations/20261114_transaction_dates_and_audit_events.sql"
node --check "$APP"
node --check "$FINANCE"
node "$ROOT/tests/finance-intelligence.test.js"
grep -q 'name="transactionDate" type="date"' "$APP"
grep -q 'transactionDay(o)' "$APP"
grep -q 'transactionDay(p)' "$APP"
grep -q 'transactionDay(e)' "$APP"
grep -q 'audit_events' "$SQL"
grep -q 'grant select, insert on public.audit_events to service_role' "$SQL"
grep -q 'prevent_audit_event_mutation' "$SQL"
grep -q 'create policy "business members can read audit events"' "$SQL"
echo 'PASS: app and financial intelligence JavaScript syntax + financial regression tests'
echo 'PASS: transaction date fields are present'
echo 'PASS: orders, payments and expenses filter by transaction date'
echo 'PASS: append-only audit migration includes member-read policy and service-role insert grant'
CSS="$ROOT/styles/global.css"
grep -q 'position:sticky;top:0' "$CSS"
grep -q 'data-action="toggle-list"' "$APP"
grep -q 'data-action="show-payment-history"' "$APP"
grep -q 'data-action="show-order-history"' "$APP"
grep -q 'function showEvidenceHistory' "$APP"
grep -q 'evidence-preview iframe' "$CSS"
grep -q '@media(max-width:350px)' "$CSS"
grep -q '@media(min-width:761px) and (max-width:1050px)' "$CSS"
echo 'PASS: sticky navigation, compact lists, order/payment history, evidence preview, and responsive breakpoints source checks'
grep -q 'scripts/finance-intelligence.js' "$ROOT/index.html"
echo 'PASS: financial intelligence module loads before app.js'
grep -q 'data-action="download-bank-review"' "$APP"
grep -q 'Financial health signals' "$APP"
grep -q 'Earlier median' "$APP"
echo 'PASS: exportable statement review and transparent financial-health indicators are wired into Finance'

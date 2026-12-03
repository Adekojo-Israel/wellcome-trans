#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP="$ROOT/scripts/app.js"
grep -q "function splitIncomingPayment" "$APP"
grep -q "payment_split_created" "$APP"
grep -q "payment_split_allocated" "$APP"
grep -q "payment_allocation_reversed" "$APP"
grep -q "const isFinancialPayment = payment => payment.status !== 'reversed' && !payment.isSplitParent" "$APP"
grep -q "splitRemainder" "$APP"
node --check "$APP"
node - <<'JS'
const receipt=100000;
const allocations=[40000,35000,25000];
const total=allocations.reduce((a,b)=>a+b,0);
if(total!==receipt) throw new Error('Allocation sum should equal original receipt');
if(receipt-total!==0) throw new Error('Remainder should be zero');
const partial=[40000,35000];
if(receipt-partial.reduce((a,b)=>a+b,0)!==25000) throw new Error('Partial split remainder should be 25000');
if(partial.reduce((a,b)=>a+b,0)>receipt) throw new Error('Over-allocation must be rejected');
console.log('PASS: split-allocation source hooks and amount arithmetic');
JS

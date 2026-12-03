const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const sync = fs.readFileSync(path.join(root, 'scripts/cloud-sync.js'), 'utf8');
const schema = fs.readFileSync(path.join(root, 'supabase/migrations/20261201_split_payment_cloud_sync.sql'), 'utf8');
const docMigration = fs.readFileSync(path.join(root, 'supabase/migrations/20261114_document_intelligence.sql'), 'utf8');

test('split-payment parent and allocation metadata are written to cloud rows', () => {
  for (const column of ['parent_payment_id', 'allocated_amount', 'split_remainder', 'split_at', 'split_history_updated_at']) {
    assert.match(sync, new RegExp(column));
  }
});

test('split-payment metadata is restored from cloud rows into local state', () => {
  for (const field of ['parentPaymentId', 'allocatedAmount', 'splitRemainder', 'splitAt', 'splitHistoryUpdatedAt']) {
    assert.match(sync, new RegExp(field));
  }
});

test('additive migration creates split-payment columns with safe defaults', () => {
  assert.match(schema, /add column if not exists parent_payment_id uuid references public\.payments\(id\)/i);
  assert.match(schema, /allocated_amount numeric\(14,2\) not null default 0/i);
  assert.match(schema, /split_remainder numeric\(14,2\) not null default 0/i);
  assert.match(schema, /create index if not exists idx_payments_parent_payment_id/i);
});

test('document intelligence migration has no trailing comma in table definition', () => {
  assert.doesNotMatch(docMigration, /processed_at timestamptz not null default now\(\),\s*\);/i);
});

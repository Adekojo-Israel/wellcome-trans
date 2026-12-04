const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '..', 'scripts/cloud-sync.js'), 'utf8');

test('auxiliary cloud collections match the verified Supabase CHECK constraint', () => {
  for (const name of ['customerCredits', 'refunds', 'paymentEvents', 'evidenceEvents', 'orderEvents', 'voice_notes', 'workspace_settings']) {
    assert.ok(source.includes(`'${name}'`), `missing collection ${name}`);
  }
  assert.ok(!source.match(/auxiliaryCollections\s*=\s*\[[^\]]*'settings'/));
});

test('auxiliary upsert conflict target matches the verified three-column primary key', () => {
  assert.match(source, /onConflict:\s*'business_id,collection_name,record_id'/);
  assert.doesNotMatch(source, /onConflict:\s*'business_id,user_id,collection_name,record_id'/);
});

test('local settings map to the allowed workspace_settings collection', () => {
  assert.match(source, /collection === 'settings' \? 'workspace_settings' : collection/);
  assert.match(source, /collection === 'workspace_settings' \? 'settings' : collection/);
});

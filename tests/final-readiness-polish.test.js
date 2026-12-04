const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('profile images use the existing singular shared Supabase bucket', () => {
  const source = read('scripts/cloud-sync.js');
  assert.match(source, /const PROFILE_BUCKET = 'wellcome-profile-image';/);
  assert.doesNotMatch(source, /const PROFILE_BUCKET = 'wellcome-profile-images';/);
  assert.match(source, /storage\.from\(PROFILE_BUCKET\)\.upload/);
  assert.match(source, /storage\.from\(PROFILE_BUCKET\)\.createSignedUrl/);
});

test('sign-out errors use the in-app notification instead of a browser alert', () => {
  const source = read('scripts/auth.js');
  assert.doesNotMatch(source, /window\.alert\s*\(/);
  assert.match(source, /We could not sign you out\. Check your connection and try again\./);
  assert.match(source, /getElementById\('toast'\)/);
});

test('Netlify security headers preserve microphone access and block framing', () => {
  const source = read('netlify.toml');
  assert.match(source, /X-Content-Type-Options = "nosniff"/);
  assert.match(source, /X-Frame-Options = "DENY"/);
  assert.match(source, /microphone=\(self\)/);
});

test('reduced-motion support remains present and saved voice actions meet 40px targets', () => {
  const css = read('styles/global.css');
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /\.voice-history-delete\{width:40px;height:40px;min-width:40px;min-height:40px;flex:0 0 40px;/);
  assert.match(css, /\.voice-history-play\{white-space:nowrap;min-height:40px/);
});


test('Kiro steering no longer describes completed fixes as outstanding blockers', () => {
  const architecture = read('.kiro/steering/architecture.md');
  const development = read('.kiro/steering/development.md');
  const security = read('.kiro/steering/security.md');
  assert.match(architecture, /wellcome-profile-image` Storage bucket\s*\(singular\)/);
  assert.doesNotMatch(architecture, /Known gap:\*\* Split-payment fields/);
  assert.doesNotMatch(architecture, /not a currently documented Google AI identifier/);
  assert.doesNotMatch(development, /Known issues that must be fixed before launch/);
  assert.doesNotMatch(security, /contains a\s*trailing comma syntax error/);
});

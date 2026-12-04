const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const app = fs.readFileSync(path.join(__dirname, '..', 'scripts/app.js'), 'utf8');
const cloud = fs.readFileSync(path.join(__dirname, '..', 'scripts/cloud-sync.js'), 'utf8');

test('business voice notes retain original audio locally and transcript metadata', () => {
  assert.match(app, /saveVoiceNote\(transcript,blob\)/);
  assert.match(app, /saveEvidenceBlob\(note\.id,audioBlob\)/);
  assert.match(app, /hasAudio:!!\(audioBlob&&audioBlob\.size\)/);
});

test('voice audio uses the existing private evidence bucket and business-scoped path', () => {
  assert.match(cloud, /storage\.from\('wellcome-evidence'\)\.upload\(path, blob/);
  assert.match(cloud, /\$\{business\.id\}\/voice-notes\//);
  assert.match(cloud, /downloadVoiceNoteAudio/);
  assert.match(cloud, /deleteVoiceNoteAudio/);
});

test('voice history offers playback and preserves audio when transcription fails', () => {
  assert.match(app, /data-action="play-voice-note"/);
  assert.match(app, /downloadVoiceNoteAudio\(note\)/);
  assert.match(app, /Audio recording saved\. Transcription is unavailable/);
});

test('chat-question recordings are not persisted as business activity notes', () => {
  const chatBranch = app.slice(app.indexOf("if(mode==='chat'){", app.indexOf('async function finishVoiceRecording')), app.indexOf("ui.transcript.value=transcript", app.indexOf('async function finishVoiceRecording')));
  assert.doesNotMatch(chatBranch, /saveVoiceNote\(/);
});


test('voice capture controls restore after a workspace render and guard duplicate starts', () => {
  assert.match(app, /function restoreVoiceCaptureUI\(\)/);
  assert.match(app, /restoreVoiceCaptureUI\(\);/);
  assert.match(app, /voiceStarting\|\|voiceFinishing\|\|voiceRecorder\?\.state==='recording'/);
  assert.match(app, /const current=voiceElements\('activity'\)/);
});

test('voice note upload avoids Storage upsert permissions and still syncs metadata after audio failure', () => {
  assert.match(cloud, /upload\(path, blob, \{ contentType: mime, upsert: false \}\)/);
  assert.match(app, /let uploadError = null/);
  assert.match(app, /await window\.WELLCOME_CLOUD\.syncCollection\('voice_notes',state\.voice_notes\)/);
});

test('workspace enforces one active audio playback across all audio elements', () => {
  assert.match(app, /document\.addEventListener\('play',[\s\S]*?activeVoiceAudio && activeVoiceAudio !== audio\) activeVoiceAudio\.pause\(\)/);
  assert.match(app, /document\.querySelectorAll\('audio'\)\.forEach\(other => \{ if \(other !== audio && !other\.paused\) other\.pause\(\); \}\)/);
});


test('voice-note metadata refreshes from Supabase while the assistant page is open', () => {
  assert.match(cloud, /async function loadCollection\(collection\)/);
  assert.match(cloud, /loadCollection, deleteAssistantChat/);
  assert.match(app, /refreshVoiceNotesFromCloud\(\)/);
  assert.match(app, /}, 3000\)/);
  assert.match(app, /visibilitychange/);
});

test('AI chat voice transcription remains in the composer after recording stops', () => {
  const chatBranch = app.slice(app.indexOf("if(mode==='chat'){", app.indexOf('async function finishVoiceRecording')), app.indexOf("ui.transcript.value=transcript", app.indexOf('async function finishVoiceRecording')));
  assert.match(chatBranch, /field\.value=transcript/);
  assert.doesNotMatch(chatBranch, /render\(\)/);
});

test('microphone permission state is checked without overriding browser site permissions', () => {
  assert.match(app, /navigator\.permissions\.query\(\{ name: 'microphone' \}\)/);
  assert.match(app, /permissionState === 'denied'/);
});

test('voice-facing failure messages do not expose raw transcription provider errors', () => {
  assert.match(app, /We saved your recording, but could not turn it into text/);
  assert.match(app, /Transcription details:/);
  assert.doesNotMatch(app, /`Transcription failed: \$\{transcriptionFailure\}`/);
});


test('voice-note metadata is sent before the larger audio upload for faster cross-device visibility', () => {
  const save = app.slice(app.indexOf('async function saveVoiceNote'), app.indexOf('async function playVoiceNote'));
  assert.ok(save.indexOf("syncCollection('voice_notes',state.voice_notes)") < save.indexOf('uploadVoiceNoteAudio(audioBlob,note)'));
  assert.match(save, /note\.cloudSyncPending = !!audioBlob\?\.size/);
});


test('voice-note deletion removes the exact shared cloud record and does not sync a stale full list', () => {
  assert.match(cloud, /async function deleteCollectionRecord\(collection, recordId\)/);
  assert.match(cloud, /\.eq\('collection_name', collection\)\.eq\('record_id', String\(recordId\)\)/);
  assert.match(cloud, /deleteCollectionRecord, loadCollection/);
  const deletion = app.slice(app.indexOf('function deleteVoiceNote'), app.indexOf('function classifyVoiceActivities'));
  assert.match(deletion, /deleteCollectionRecord\('voice_notes', id\)/);
  assert.doesNotMatch(deletion, /syncCollection\('voice_notes',remaining\)/);
});

test('voice-note cloud hydration does not resurrect stale local records deleted on another device', () => {
  const hydration = cloud.slice(cloud.indexOf('// Load auxiliary business records'), cloud.indexOf('ready = true;'));
  assert.match(hydration, /if \(collection === 'voice_notes'\)/);
  assert.match(hydration, /row\.cloudSyncPending/);
  assert.match(hydration, /cloud is authoritative/);
});

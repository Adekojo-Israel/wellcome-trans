#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP="$ROOT/scripts/app.js"
EDGE="$ROOT/supabase/functions/smart-function/index.ts"
node --check "$APP"
node "$ROOT/tests/test-ai-fallback-runtime.js"
grep -q 'function manualAssistantFallback(question)' "$APP"
grep -q 'Outstanding balances' "$APP"
grep -q 'Business performance' "$APP"
grep -q 'inventory or stock ledger' "$APP"
grep -q 'askGroq' "$EDGE"
grep -q 'GEMINI_API_KEY' "$EDGE"
grep -q 'GROQ_API_KEY' "$EDGE"
grep -q 'auth/v1/user' "$EDGE"
if grep -Eq 'GROQ_API_KEY|GEMINI_API_KEY' "$ROOT/scripts/"*.js; then echo 'FAIL: provider secret reference found in browser JavaScript'; exit 1; fi
echo 'PASS: business-aware local fallback, Gemini/Groq server failover, auth validation, and browser-secret guard'

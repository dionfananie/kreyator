#!/usr/bin/env bash
# Runs the connector and content smoke tests against the mock provider API.
# It backs up .dev.vars, adds mock keys, restarts the dev server, runs the tests,
# then restores .dev.vars and stops the mock and the dev server it started.
set -u
cd "$(dirname "$0")/.."
cp .dev.vars /tmp/kreyator-dev.vars.bak
cleanup() {
  cp /tmp/kreyator-dev.vars.bak .dev.vars
  pkill -f "scripts/mock-ai.mjs" 2>/dev/null
  pkill -f rsbuild-dev.mjs 2>/dev/null
  echo "restored .dev.vars"
}
trap cleanup EXIT

pkill -f rsbuild-dev.mjs 2>/dev/null; sleep 1
(setsid nohup node scripts/mock-ai.mjs 4999 > /tmp/mock-ai.log 2>&1 &)
grep -v -E '^(DEEPSEEK_API_KEY|ELEVENLABS_API_KEY|CONNECTOR_ENCRYPTION_KEY|PROVIDER_BASE_URL|RENDER_URL)=' .dev.vars > /tmp/kreyator-dev.vars.new
cat >> /tmp/kreyator-dev.vars.new <<'EOF'
DEEPSEEK_API_KEY=mock-key
ELEVENLABS_API_KEY=mock-key
CONNECTOR_ENCRYPTION_KEY=mock-encryption-secret-for-tests
PROVIDER_BASE_URL=http://localhost:4999
EOF
# Render runs only when the render image is up: docker run -d -p 8080:8080 kreyator-render:dev
if curl -s -m 2 http://localhost:8080/health >/dev/null; then
  echo "RENDER_URL=http://localhost:8080" >> /tmp/kreyator-dev.vars.new
else
  echo "(render service not running on :8080; render steps will check RENDER_NOT_CONFIGURED)"
fi
cp /tmp/kreyator-dev.vars.new .dev.vars
(setsid nohup npm run dev > /tmp/kreyator-dev.log 2>&1 &)
for _ in $(seq 1 60); do curl -s -o /dev/null http://localhost:4173/login && break; sleep 1; done

bash scripts/smoke-connectors.sh; R1=$?
SMOKE_MOCK=1 bash scripts/smoke-content.sh; R2=$?
[ "$R1" = 0 ] && [ "$R2" = 0 ]

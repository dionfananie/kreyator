#!/usr/bin/env bash
# API smoke test against a local dev server (needs DEV_EMAIL_LOGIN=1 in .dev.vars).
# Creates two throwaway users and checks auth, settings revisions, connector listing,
# and that one user cannot read another user's data.
set -u
BASE=${BASE:-http://localhost:4173}
TMP=$(mktemp -d)
PASS=0; FAIL=0
ok()   { echo "  ok   $1"; PASS=$((PASS+1)); }
bad()  { echo "  FAIL $1"; FAIL=$((FAIL+1)); }
expect() { [ "$2" = "$3" ] && ok "$1 ($3)" || bad "$1: expected $2, got $3"; }

req() { # jar method path [json]
  local jar=$1 m=$2 p=$3 body=${4:-}
  if [ -n "$body" ]; then
    curl -s -o "$TMP/body" -w '%{http_code}' -b "$jar" -c "$jar" -X "$m" \
      -H 'Content-Type: application/json' -H "Origin: $BASE" --data "$body" "$BASE$p"
  else
    curl -s -o "$TMP/body" -w '%{http_code}' -b "$jar" -c "$jar" -X "$m" -H "Origin: $BASE" "$BASE$p"
  fi
}
field() { node -e "let d={};try{d=JSON.parse(require('fs').readFileSync('$TMP/body','utf8'))}catch{};let v;try{v=$1}catch{};console.log(v===undefined?'':typeof v==='object'?JSON.stringify(v):v)"; }

if ! curl -s -o /dev/null "$BASE/login"; then echo "dev server not reachable at $BASE"; exit 2; fi
STAMP=$(date +%s)
A="$TMP/a.jar"; B="$TMP/b.jar"
echo "== auth"
expect "unauthenticated /api/v1/me" 401 "$(req "$A" GET /api/v1/me)"
expect "sign up A" 200 "$(req "$A" POST /api/auth/sign-up/email "{\"email\":\"smoke-a-$STAMP@example.test\",\"password\":\"smoke-pass-123\",\"name\":\"Smoke A\"}")"
expect "sign up B" 200 "$(req "$B" POST /api/auth/sign-up/email "{\"email\":\"smoke-b-$STAMP@example.test\",\"password\":\"smoke-pass-123\",\"name\":\"Smoke B\"}")"
expect "me A" 200 "$(req "$A" GET /api/v1/me)"
WS_A=$(field 'd.workspace.id')
[ -n "$WS_A" ] && ok "workspace created for A" || bad "no workspace for A"

echo "== settings"
expect "get settings" 200 "$(req "$A" GET /api/v1/settings)"
REV=$(field 'd.settings.revision')
expect "default timezone" "Asia/Jakarta" "$(field 'd.settings.timezone')"
expect "patch timezone" 200 "$(req "$A" PATCH /api/v1/settings "{\"expectedRevision\":$REV,\"timezone\":\"Asia/Makassar\"}")"
expect "revision bumped" $((REV+1)) "$(field 'd.settings.revision')"
expect "stale revision" 409 "$(req "$A" PATCH /api/v1/settings "{\"expectedRevision\":$REV,\"lang\":\"en\"}")"
expect "conflict code" REVISION_CONFLICT "$(field 'd.error.code')"
expect "invalid timezone" 422 "$(req "$A" PATCH /api/v1/settings "{\"expectedRevision\":$((REV+1)),\"timezone\":\"Mars/Base\"}")"
expect "B settings untouched" 200 "$(req "$B" GET /api/v1/settings)"
expect "B timezone" "Asia/Jakarta" "$(field 'd.settings.timezone')"
expect "cross-origin write blocked" 403 "$(curl -s -o /dev/null -w '%{http_code}' -b "$A" -X PATCH -H 'Content-Type: application/json' -H 'Origin: https://evil.example' --data '{"expectedRevision":1}' "$BASE/api/v1/settings")"

echo "== connectors (server side)"
expect "unauthenticated connectors" 401 "$(req "$TMP/none.jar" GET /api/v1/connectors)"
expect "A connectors" 200 "$(req "$A" GET /api/v1/connectors)"
expect "all 7 listed" 7 "$(field 'd.connectors.length')"
expect "no runner field" undefined "$(field 'typeof d.runners')"
expect "deepseek starts unknown" unknown "$(field 'd.connectors.find(c=>c.provider==="deepseek").state')"
expect "claude is a product connector" product "$(field 'd.connectors.find(c=>c.provider==="claude").method')"
expect "tebar uses the user key" user_key "$(field 'd.connectors.find(c=>c.provider==="tebar").method')"
expect "unknown connector" 404 "$(req "$A" POST /api/v1/connectors/nope/connect)"
expect "test before connect" 409 "$(req "$A" POST /api/v1/connectors/deepseek/test)"
expect "removed runner route" 404 "$(req "$A" POST /api/v1/runner-pairings)"
expect "tebar needs a key" 400 "$(req "$A" POST /api/v1/connectors/tebar/connect)"
expect "claude takes no user key" 400 "$(req "$A" POST /api/v1/connectors/claude/connect '{"key":"sk-ant-whatever-12345"}')"
expect "cross-origin connect blocked" 403 "$(curl -s -o /dev/null -w '%{http_code}' -b "$A" -X POST -H 'Content-Type: application/json' -H 'Origin: https://evil.example' --data '{}' "$BASE/api/v1/connectors/deepseek/connect")"
expect "B sees no state of A" 200 "$(req "$B" GET /api/v1/connectors)"
expect "B deepseek unknown" unknown "$(field 'd.connectors.find(c=>c.provider==="deepseek").state')"

echo "== delete test users"
expect "delete A" 200 "$(req "$A" POST /api/auth/delete-user '{}')"
expect "delete B" 200 "$(req "$B" POST /api/auth/delete-user '{}')"
expect "A gone" 401 "$(req "$A" GET /api/v1/me)"

rm -rf "$TMP"
echo "passed $PASS, failed $FAIL"
[ "$FAIL" = 0 ]

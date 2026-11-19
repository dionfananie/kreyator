#!/usr/bin/env bash
# API smoke test against a local dev server (needs DEV_EMAIL_LOGIN=1 in .dev.vars).
# Creates two throwaway users and checks auth, settings revisions, runner pairing,
# the job round trip, and that one user cannot read another user's data.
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

echo "== runner pairing"
expect "create pairing A" 201 "$(req "$A" POST /api/v1/runner-pairings)"
CODE=$(field 'd.code')
expect "pair with code" 201 "$(curl -s -o "$TMP/body" -w '%{http_code}' -X POST -H 'Content-Type: application/json' --data "{\"code\":\"$CODE\",\"name\":\"smoke-runner\",\"platform\":\"test\"}" "$BASE/api/v1/runner/pair")"
TOKEN=$(field 'd.token')
expect "code is single use" 400 "$(curl -s -o "$TMP/body" -w '%{http_code}' -X POST -H 'Content-Type: application/json' --data "{\"code\":\"$CODE\",\"name\":\"x\",\"platform\":\"x\"}" "$BASE/api/v1/runner/pair")"
hb() { curl -s -o "$TMP/body" -w '%{http_code}' -X POST -H 'Content-Type: application/json' -H "Authorization: Bearer $1" --data "$2" "$BASE/api/v1/runner/heartbeat"; }
expect "heartbeat" 200 "$(hb "$TOKEN" '{"version":"smoke","connectors":[{"provider":"deepseek","state":"connected","detail":"smoke"}]}')"
expect "bad runner token" 401 "$(hb krr_nope '{}')"
expect "A connectors" 200 "$(req "$A" GET /api/v1/connectors)"
expect "A runner online" true "$(field 'd.runners[0].online')"
expect "A deepseek connected" connected "$(field 'd.connectors.find(c=>c.provider==="deepseek").state')"
expect "B sees no runner" 200 "$(req "$B" GET /api/v1/connectors)"
expect "B runner count" 0 "$(field 'd.runners.length')"
expect "B deepseek unknown" unknown "$(field 'd.connectors.find(c=>c.provider==="deepseek").state')"

echo "== jobs"
expect "A queues test" 202 "$(req "$A" POST /api/v1/connectors/deepseek/test)"
JOB=$(field 'd.jobId')
expect "unknown connector" 404 "$(req "$A" POST /api/v1/connectors/nope/test)"
expect "B cannot read A job" 404 "$(req "$B" GET /api/v1/jobs/$JOB)"
expect "B heartbeat-less claim" 401 "$(hb "" '{}')"
expect "runner claims job" 200 "$(hb "$TOKEN" '{}')"
expect "claimed job id" "$JOB" "$(field 'd.jobs[0]?.id')"
expect "A job running" 200 "$(req "$A" GET /api/v1/jobs/$JOB)"
expect "state running" running "$(field 'd.job.state')"
expect "runner reports result" 200 "$(curl -s -o "$TMP/body" -w '%{http_code}' -X POST -H 'Content-Type: application/json' -H "Authorization: Bearer $TOKEN" --data '{"ok":false,"errorCode":"KEY_REJECTED","errorMessage":"DeepSeek menolak kunci (401).","connector":{"provider":"deepseek","state":"error","detail":"401"}}' "$BASE/api/v1/runner/jobs/$JOB/result")"
expect "A job failed" 200 "$(req "$A" GET /api/v1/jobs/$JOB)"
expect "error code kept" KEY_REJECTED "$(field 'd.job.errorCode')"

echo "== revoke"
RID=$(req "$A" GET /api/v1/connectors >/dev/null; field 'd.runners[0].id')
expect "B cannot revoke A runner" 404 "$(req "$B" DELETE /api/v1/runners/$RID)"
expect "A revokes runner" 200 "$(req "$A" DELETE /api/v1/runners/$RID)"
expect "revoked token rejected" 401 "$(hb "$TOKEN" '{}')"

echo "== delete test users"
expect "delete A" 200 "$(req "$A" POST /api/auth/delete-user '{}')"
expect "delete B" 200 "$(req "$B" POST /api/auth/delete-user '{}')"
expect "A gone" 401 "$(req "$A" GET /api/v1/me)"

rm -rf "$TMP"
echo "passed $PASS, failed $FAIL"
[ "$FAIL" = 0 ]

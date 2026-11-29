#!/usr/bin/env bash
# Connector flow against the mock provider API (scripts/mock-ai.mjs).
# Needs these in .dev.vars, then a restart of `npm run dev`:
#   DEEPSEEK_API_KEY=test  ELEVENLABS_API_KEY=test  CONNECTOR_ENCRYPTION_KEY=any-long-string
#   PROVIDER_BASE_URL=http://localhost:4999
# scripts/kr-mock-env.sh does that and restores the file afterwards.
set -u
BASE=${BASE:-http://localhost:4173}
TMP=$(mktemp -d)
PASS=0; FAIL=0
ok()   { echo "  ok   $1"; PASS=$((PASS+1)); }
bad()  { echo "  FAIL $1"; FAIL=$((FAIL+1)); }
expect() { [ "$2" = "$3" ] && ok "$1 ($3)" || bad "$1: expected $2, got $3"; }
req() {
  local jar=$1 m=$2 p=$3 body=${4:-}
  if [ -n "$body" ]; then
    curl -s -o "$TMP/body" -w '%{http_code}' -b "$jar" -c "$jar" -X "$m" -H 'Content-Type: application/json' -H "Origin: $BASE" --data "$body" "$BASE$p"
  else
    curl -s -o "$TMP/body" -w '%{http_code}' -b "$jar" -c "$jar" -X "$m" -H "Origin: $BASE" "$BASE$p"
  fi
}
field() { node -e "let d={};try{d=JSON.parse(require('fs').readFileSync('$TMP/body','utf8'))}catch{};let v;try{v=$1}catch{};console.log(v===undefined?'':typeof v==='object'?JSON.stringify(v):v)"; }
st() { field "d.connectors.find(c=>c.provider==='$1').$2"; }

curl -s -o /dev/null "$BASE/login" || { echo "dev server not reachable at $BASE"; exit 2; }
STAMP=$(date +%s)
A="$TMP/a.jar"; B="$TMP/b.jar"
req "$A" POST /api/auth/sign-up/email "{\"email\":\"con-a-$STAMP@example.test\",\"password\":\"smoke-pass-123\",\"name\":\"Con A\"}" >/dev/null
req "$B" POST /api/auth/sign-up/email "{\"email\":\"con-b-$STAMP@example.test\",\"password\":\"smoke-pass-123\",\"name\":\"Con B\"}" >/dev/null

echo "== availability"
req "$A" GET /api/v1/connectors >/dev/null
expect "deepseek available" true "$(st deepseek available)"
expect "elevenlabs available" true "$(st elevenlabs available)"
expect "claude not configured" false "$(st claude available)"
expect "tebar available (encryption key set)" true "$(st tebar available)"

echo "== product connectors"
expect "connect unconfigured claude" 503 "$(req "$A" POST /api/v1/connectors/claude/connect)"
expect "error code" PROVIDER_NOT_CONFIGURED "$(field 'd.error.code')"
expect "connect deepseek" 200 "$(req "$A" POST /api/v1/connectors/deepseek/connect)"
expect "deepseek connected" connected "$(st deepseek state)"
expect "B unaffected" unknown "$(req "$B" GET /api/v1/connectors >/dev/null; st deepseek state)"
expect "test deepseek" 200 "$(req "$A" POST /api/v1/connectors/deepseek/test)"
expect "reply from provider" "Menjawab: OK" "$(field 'd.message')"
expect "test too fast" 429 "$(req "$A" POST /api/v1/connectors/deepseek/test)"
expect "B cannot test A connector" 409 "$(req "$B" POST /api/v1/connectors/deepseek/test)"
echo "== ElevenLabs (the user's own account)"
expect "elevenlabs needs the user's account" 400 "$(req "$A" POST /api/v1/connectors/elevenlabs/connect)"
expect "bad ElevenLabs key refused" 400 "$(req "$A" POST /api/v1/connectors/elevenlabs/connect '{"key":"bad-el-key"}')"
expect "ElevenLabs API key accepted" 200 "$(req "$A" POST /api/v1/connectors/elevenlabs/connect '{"key":"good-el-key-123"}')"
expect "linked via key" key "$(st elevenlabs linkedVia)"
expect "voices from the account (REST)" 200 "$(req "$A" GET /api/v1/voices)"
expect "  Indonesian and own voices only, via REST" "2 rest" "$(field 'd.voices.length + " " + d.via')"
expect "  English stock voices left out" "5 Andi" "$(field 'd.total + " " + d.voices.map(v=>v.name).filter(n=>n!=="Suara Saya").join()')"
expect "  Indonesian voice marked" true "$(field "d.voices.find(v=>v.name==='Andi').indonesian")"
expect "  own (cloned) voice first" "Suara Saya" "$(field 'd.voices[0].name')"
expect "  tone from labels" "male" "$(field 'd.voices[0].tone')"
expect "  marked as own" true "$(field 'd.voices[0].own')"
expect "  preview url kept" "https://example.test/own.mp3" "$(field 'd.voices[0].previewUrl')"
expect "B has no voices" 409 "$(req "$B" GET /api/v1/voices)"
expect "disconnect elevenlabs" 200 "$(req "$A" POST /api/v1/connectors/elevenlabs/disconnect)"
expect "elevenlabs back to unknown" unknown "$(st elevenlabs state)"
expect "no voices when disconnected" 409 "$(req "$A" GET /api/v1/voices)"
R=$(curl -s -o /dev/null -w '%{redirect_url}' -b "$A" -c "$A" "$BASE/api/v1/connectors/elevenlabs/oauth/start")
case "$R" in *"/el/oauth/authorize?"*"client_id=https"*) ok "ElevenLabs sign-in uses the metadata URL as client_id" ;; *) bad "elevenlabs start: $R" ;; esac
R=$(curl -s -o /dev/null -w '%{redirect_url}' -b "$A" -c "$A" "$R")
R=$(curl -s -o /dev/null -w '%{redirect_url}' -b "$A" -c "$A" "$R")
case "$R" in *"/settings?"*"oauth=elevenlabs"*"ok=1"*) ok "ElevenLabs signed in" ;; *) bad "elevenlabs finish: $R" ;; esac
req "$A" GET /api/v1/connectors >/dev/null
expect "elevenlabs linked via OAuth" oauth "$(st elevenlabs linkedVia)"
expect "elevenlabs test" 200 "$(req "$A" POST /api/v1/connectors/elevenlabs/test)"
case "$(field 'd.message')" in "REST: Paket free"*"MCP: 3 tool tersedia.") ok "ElevenLabs REST and MCP accept the token" ;; *) bad "elevenlabs test: $(field 'd.message')" ;; esac
expect "metadata document is public" 200 "$(curl -s -o "$TMP/cm.json" -w '%{http_code}' "$BASE/oauth/client-metadata.json")"
expect "  lists the ElevenLabs callback" true "$(node -e "console.log(require('$TMP/cm.json').redirect_uris.includes('$BASE/api/v1/connectors/elevenlabs/oauth/callback'))")"
expect "voices with the OAuth token" 200 "$(req "$A" GET /api/v1/voices)"
expect "  REST refused it, MCP served the list" "2 mcp" "$(field 'd.voices.length + " " + d.via')"
expect "disconnect ElevenLabs OAuth" 200 "$(req "$A" POST /api/v1/connectors/elevenlabs/disconnect)"

echo "== Tebar (user's own key)"
expect "bad key rejected" 400 "$(req "$A" POST /api/v1/connectors/tebar/connect '{"key":"wrong-key-123456"}')"
expect "rejection code" KEY_REJECTED "$(field 'd.error.code')"
expect "not stored after rejection" unknown "$(req "$A" GET /api/v1/connectors >/dev/null; st tebar state)"
expect "good key accepted" 200 "$(req "$A" POST /api/v1/connectors/tebar/connect '{"key":"good-tebar-key"}')"
expect "tebar connected" connected "$(st tebar state)"
expect "key never returned" "" "$(field 'JSON.stringify(d).includes("good-tebar-key") ? "LEAK" : ""')"
expect "list never returns it" "" "$(req "$A" GET /api/v1/connectors >/dev/null; field 'JSON.stringify(d).includes("good-tebar-key") ? "LEAK" : ""')"
expect "B has no tebar" unknown "$(req "$B" GET /api/v1/connectors >/dev/null; st tebar state)"
expect "disconnect tebar" 200 "$(req "$A" POST /api/v1/connectors/tebar/disconnect)"
expect "tebar gone" unknown "$(st tebar state)"

echo "== Tebar OAuth (mock authorization server)"
hop() { curl -s -o /dev/null -w '%{http_code} %{redirect_url}' -b "$1" -c "$1" "$2"; }
R=$(hop "$A" "$BASE/api/v1/connectors/tebar/oauth/start"); AUTH=${R#* }
expect "start redirects to Tebar sign-in" 302 "${R%% *}"
case "$AUTH" in *"/oauth/authorize?"*) ;; *) bad "not an authorize URL: $AUTH" ;; esac
for P in "code_challenge=" "code_challenge_method=S256" "state=" "client_id=" "redirect_uri="; do
  case "$AUTH" in *"$P"*) ;; *) bad "authorize URL lacks $P" ;; esac
done
ok "authorize URL has PKCE, state, client and redirect"
R=$(hop "$A" "$AUTH"); CB=${R#* }
case "$CB" in "$BASE/api/v1/connectors/tebar/oauth/callback?code="*) ok "Tebar returns to our callback" ;; *) bad "callback: $CB" ;; esac
expect "B cannot use A's sign-in" 302 "$(curl -s -o /dev/null -w '%{http_code}' -b "$B" "$CB")"
R=$(hop "$A" "$CB")
case "${R#* }" in *"/settings?"*"oauth=tebar"*"error="*) ok "state is single use (B's attempt burned it)" ;; *) bad "after B: ${R#* }" ;; esac
R=$(hop "$A" "$BASE/api/v1/connectors/tebar/oauth/start"); R=$(hop "$A" "${R#* }"); R=$(hop "$A" "${R#* }")
case "${R#* }" in *"/settings?"*"ok=1"*) ok "signed in, back to Settings" ;; *) bad "finish: ${R#* }" ;; esac
req "$A" GET /api/v1/connectors >/dev/null
expect "tebar connected" connected "$(st tebar state)"
expect "linked via OAuth" oauth "$(st tebar linkedVia)"
expect "token never returned" "" "$(field 'JSON.stringify(d).includes("good-tebar-key") || JSON.stringify(d).includes("mock-refresh") ? "LEAK" : ""')"
expect "test reads REST and MCP" 200 "$(req "$A" POST /api/v1/connectors/tebar/test)"
case "$(field 'd.message')" in "REST: Kunci diterima. MCP: 2 tool tersedia.") ok "REST and MCP accept the token" ;; *) bad "test message: $(field 'd.message')" ;; esac
expect "accounts with the OAuth token" 200 "$(req "$A" GET /api/v1/publish/accounts)"
expect "bad state refused" 302 "$(curl -s -o /dev/null -w '%{http_code}' -b "$A" "$BASE/api/v1/connectors/tebar/oauth/callback?code=x&state=forged")"
expect "disconnect OAuth" 200 "$(req "$A" POST /api/v1/connectors/tebar/disconnect)"
expect "tebar gone again" unknown "$(st tebar state)"

echo "== cleanup"
expect "delete A" 200 "$(req "$A" POST /api/auth/delete-user '{}')"
expect "delete B" 200 "$(req "$B" POST /api/auth/delete-user '{}')"
rm -rf "$TMP"
echo; echo "passed $PASS, failed $FAIL"
[ "$FAIL" = 0 ]

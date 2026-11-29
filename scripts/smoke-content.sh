#!/usr/bin/env bash
# Content pipeline smoke test against a local dev server (DEV_EMAIL_LOGIN=1).
# Run it through scripts/smoke-mock.sh to use the mock provider API: the user
# connects DeepSeek, then the full idea -> script -> approval -> storyboard path
# runs. Without a server key it checks that generation refuses with AI_NOT_CONFIGURED.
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
wait_stage() { # jar contentId stage
  for _ in $(seq 1 20); do
    req "$1" GET "/api/v1/contents/$2" >/dev/null
    [ "$(field 'd.content.stage')" = "$3" ] && return 0
    sleep 0.5
  done
  return 1
}

curl -s -o /dev/null "$BASE/login" || { echo "dev server not reachable at $BASE"; exit 2; }
STAMP=$(date +%s)
A="$TMP/a.jar"; B="$TMP/b.jar"
req "$A" POST /api/auth/sign-up/email "{\"email\":\"cnt-a-$STAMP@example.test\",\"password\":\"smoke-pass-123\",\"name\":\"Cnt A\"}" >/dev/null
req "$B" POST /api/auth/sign-up/email "{\"email\":\"cnt-b-$STAMP@example.test\",\"password\":\"smoke-pass-123\",\"name\":\"Cnt B\"}" >/dev/null

echo "== auth and validation"
expect "no session" 401 "$(req "$TMP/none.jar" GET /api/v1/channels)"
expect "empty channel name" 400 "$(req "$A" POST /api/v1/channels '{"name":""}')"
expect "unknown route" 404 "$(req "$A" GET /api/v1/nope)"

echo "== channels"
expect "create channel" 201 "$(req "$A" POST /api/v1/channels '{"name":"bang oppia","platform":"tiktok","contentStyle":"faceless, Indonesian"}')"
CH=$(field 'd.channel.id')
expect "list channels" 1 "$(req "$A" GET /api/v1/channels >/dev/null; field 'd.channels.length')"
expect "B cannot read A channel" 404 "$(req "$B" GET "/api/v1/channels/$CH")"
expect "patch channel" 200 "$(req "$A" PATCH "/api/v1/channels/$CH" '{"description":"history shorts"}')"

echo "== contents and revisions"
expect "create content" 201 "$(req "$A" POST /api/v1/contents "{\"channelId\":\"$CH\",\"title\":\"First\"}")"
C1=$(field 'd.content.id')
expect "starts at draft" draft "$(field 'd.content.stage')"
expect "stale revision" 409 "$(req "$A" PATCH "/api/v1/contents/$C1" '{"title":"X","expectedRevision":9}')"
expect "good revision" 200 "$(req "$A" PATCH "/api/v1/contents/$C1" '{"title":"First v2","expectedRevision":1}')"
expect "B cannot read A content" 404 "$(req "$B" GET "/api/v1/contents/$C1")"
expect "approve without script" 409 "$(req "$A" POST "/api/v1/contents/$C1/approve-script")"
expect "retry when not failed" 409 "$(req "$A" POST "/api/v1/contents/$C1/retry")"
expect "storyboard before approval" 409 "$(req "$A" POST "/api/v1/contents/$C1/start-production")"

echo "== batch"
expect "create batch" 201 "$(req "$A" POST /api/v1/batches "{\"channelId\":\"$CH\",\"name\":\"Week 1\"}")"
BA=$(field 'd.batch.id')
# Connect the AI only under scripts/smoke-mock.sh: against a dev server with a
# real provider key this would spend real credits.
[ "${SMOKE_MOCK:-}" = 1 ] && req "$A" POST /api/v1/connectors/deepseek/connect >/dev/null
GEN=$(req "$A" POST "/api/v1/batches/$BA/generate-ideas" '{"count":3}')
if [ "$GEN" = 503 ]; then
  expect "AI not configured" AI_NOT_CONFIGURED "$(field 'd.error.code')"
  echo "  (set up the mock AI to run the generation path)"
else
  expect "generate ideas accepted" 202 "$GEN"
  for _ in $(seq 1 20); do req "$A" GET "/api/v1/batches/$BA" >/dev/null; [ "$(field 'd.batch.status')" = ready ] && break; sleep 0.5; done
  expect "batch ready" ready "$(field 'd.batch.status')"
  expect "3 ideas created" 3 "$(field 'd.contents.length')"
  expect "items start at idea" idea "$(field 'd.contents[0].stage')"
  ID=$(field 'd.contents[0].id')
  expect "generate scripts for batch" 202 "$(req "$A" POST "/api/v1/batches/$BA/generate-scripts")"
  wait_stage "$A" "$ID" script_review && ok "item reaches script_review" || bad "item stuck before script_review"
  expect "script saved" Hook "$(req "$A" GET "/api/v1/contents/$ID" >/dev/null; field 'd.script.hook')"
  expect "approve script" 200 "$(req "$A" POST "/api/v1/contents/$ID/approve-script")"
  expect "start storyboard" 202 "$(req "$A" POST "/api/v1/contents/$ID/start-production")"
  wait_stage "$A" "$ID" asset_generating && ok "item reaches asset_generating" || bad "storyboard did not finish"
  req "$A" GET "/api/v1/contents/$ID" >/dev/null
  expect "storyboard asset stored" storyboard "$(field 'd.assets[0].type')"
  expect "B cannot start A job" 404 "$(req "$B" POST "/api/v1/contents/$ID/generate-script")"

  echo "== render"
  RS=$(req "$A" POST "/api/v1/contents/$ID/render")
  if [ "$RS" = 503 ]; then
    expect "render not configured" RENDER_NOT_CONFIGURED "$(field 'd.error.code')"
  else
    expect "render accepted" 202 "$RS"
    expect "no second render while one runs" 409 "$(req "$A" POST "/api/v1/contents/$ID/render")"
    expect "B cannot render A item" 404 "$(req "$B" POST "/api/v1/contents/$ID/render")"
    for _ in $(seq 1 120); do
      req "$A" GET "/api/v1/contents/$ID" >/dev/null
      S=$(field 'd.content.stage'); [ "$S" = completed ] || [ "$S" = failed ] || [ "$S" = revision_required ] && break
      sleep 2
    done
    expect "render completed (QA passed)" completed "$(field 'd.content.stage')"
    expect "video asset stored" true "$(field "d.assets.some(a=>a.type==='video' && a.storageKey.endsWith('.mp4'))")"
    expect "feed carries the video url" "/api/v1/contents/$ID/video" "$(req "$A" GET /api/v1/studio >/dev/null; field "d.items.find(i=>i.id==='$ID').video.url")"
    expect "video plays" 200 "$(curl -s -o "$TMP/v.mp4" -w '%{http_code}' -b "$A" "$BASE/api/v1/contents/$ID/video")"
    expect "it is an mp4" ftyp "$(head -c 8 "$TMP/v.mp4" | tail -c 4)"
    expect "range request" 206 "$(curl -s -o /dev/null -w '%{http_code}' -b "$A" -H 'Range: bytes=0-99' "$BASE/api/v1/contents/$ID/video")"
    expect "B cannot fetch A video" 404 "$(curl -s -o /dev/null -w '%{http_code}' -b "$B" "$BASE/api/v1/contents/$ID/video")"
    expect "re-render allowed when done" 202 "$(req "$A" POST "/api/v1/contents/$ID/render")"
    # The stage is already "completed" from the first render, and the re-render may
    # wait in the queue: wait for this job itself to finish.
    for _ in $(seq 1 150); do
      req "$A" GET "/api/v1/contents/$ID/production-status" >/dev/null
      JS=$(field 'd.job.status'); [ "$JS" = succeeded ] || [ "$JS" = failed ] && break
      sleep 2
    done
    expect "re-render job finished" succeeded "$JS"
    req "$A" GET "/api/v1/contents/$ID" >/dev/null
    expect "one video after re-render" 1 "$(field "d.assets.filter(a=>a.type==='video').length")"

    echo "== publish (mock Tebar)"
    expect "accounts need Tebar connected" 409 "$(req "$A" GET /api/v1/publish/accounts)"
    expect "connect Tebar" 200 "$(req "$A" POST /api/v1/connectors/tebar/connect '{"key":"good-tebar-key"}')"
    expect "list accounts" 200 "$(req "$A" GET /api/v1/publish/accounts)"
    expect "four video-capable accounts" 4 "$(field 'd.accounts.length')"
    expect "expired account is inactive" false "$(field "d.accounts.find(a=>a.id==='acc-x-old').active")"
    expect "tiktok privacy options" SELF_ONLY "$(field "d.accounts.find(a=>a.platform==='tiktok').tiktok.privacyOptions[2]")"
    expect "tiktok without privacy" 400 "$(req "$A" POST "/api/v1/contents/$ID/publish" '{"mode":"now","caption":"x","targets":[{"accountId":"acc-tiktok"}]}')"
    expect "  points at the field" "Pilih privasi TikTok." "$(field "d.error.fieldErrors['targets.0.privacyLevel']")"
    expect "privacy not offered" 400 "$(req "$A" POST "/api/v1/contents/$ID/publish" '{"mode":"now","caption":"x","targets":[{"accountId":"acc-tiktok","privacyLevel":"MUTUAL_FOLLOW_FRIENDS"}]}')"
    expect "youtube without made_for_kids" 400 "$(req "$A" POST "/api/v1/contents/$ID/publish" '{"mode":"now","caption":"x","targets":[{"accountId":"acc-yt","youtubeTitle":"Judul"}]}')"
    expect "expired account refused" 400 "$(req "$A" POST "/api/v1/contents/$ID/publish" '{"mode":"now","caption":"x","targets":[{"accountId":"acc-x-old"}]}')"
    expect "unknown account refused" 400 "$(req "$A" POST "/api/v1/contents/$ID/publish" '{"mode":"now","caption":"x","targets":[{"accountId":"someone-else"}]}')"
    expect "schedule in the past refused" 400 "$(req "$A" POST "/api/v1/contents/$ID/publish" '{"mode":"schedule","scheduledAt":"2020-01-01T10:00:00+07:00","caption":"x","targets":[{"accountId":"acc-ig"}]}')"
    expect "B cannot publish A item" 404 "$(req "$B" POST "/api/v1/contents/$ID/publish" '{"mode":"now","caption":"x","targets":[{"accountId":"acc-ig"}]}')"
    expect "not rendered refused" 409 "$(req "$A" POST "/api/v1/contents/$C1/publish" '{"mode":"now","caption":"x","targets":[{"accountId":"acc-ig"}]}')"
    expect "publish now" 202 "$(req "$A" POST "/api/v1/contents/$ID/publish" '{"mode":"now","caption":"Caption uji #sejarah","aiLabel":true,"targets":[{"accountId":"acc-tiktok","privacyLevel":"SELF_ONLY"},{"accountId":"acc-ig"},{"accountId":"acc-yt","youtubeTitle":"Judul uji","madeForKids":false}]}')"
    PUB=$(field 'd.publicationId')
    for _ in $(seq 1 30); do req "$A" GET /api/v1/studio >/dev/null; S=$(field "d.items.find(i=>i.id==='$ID').publication?.status"); [ "$S" = publishing ] || [ "$S" = failed ] && break; sleep 0.5; done
    expect "sent to Tebar" publishing "$S"
    expect "three targets pending" 3 "$(field "d.items.find(i=>i.id==='$ID').publication.targets.filter(t=>t.status==='pending').length")"
    expect "refresh reads results" 200 "$(req "$A" POST "/api/v1/publications/$PUB/refresh")"
    expect "published" published "$(field 'd.publication.status')"
    expect "permalink per account" 3 "$(field "d.publication.targets.filter(t=>t.permalink).length")"
    expect "B cannot refresh A" 404 "$(req "$B" POST "/api/v1/publications/$PUB/refresh")"
    expect "video stays completed" completed "$(req "$A" GET "/api/v1/contents/$ID" >/dev/null; field 'd.content.stage')"
    AT=$(node -e "const d=new Date(Date.now()+3*3600e3);console.log(d.toISOString().replace(/\.\d+Z$/,'+00:00'))")
    expect "schedule" 202 "$(req "$A" POST "/api/v1/contents/$ID/publish" "{\"mode\":\"schedule\",\"scheduledAt\":\"$AT\",\"caption\":\"Terjadwal\",\"targets\":[{\"accountId\":\"acc-ig\"}]}")"
    for _ in $(seq 1 30); do req "$A" GET /api/v1/studio >/dev/null; S=$(field "d.items.find(i=>i.id==='$ID').publication?.status"); [ "$S" = scheduled ] || [ "$S" = failed ] && break; sleep 0.5; done
    expect "scheduled on Tebar" scheduled "$S"

    echo "== automation: approval stop, voice over, render with voice, auto publish"
    meta_of() { node -e "const a=JSON.parse(require('fs').readFileSync('$TMP/body','utf8')).assets.find(a=>a.type==='$1');const m=a&&(typeof a.metadata==='string'?JSON.parse(a.metadata):a.metadata);let v;try{v=$2}catch{};console.log(v===undefined?'':typeof v==='object'?JSON.stringify(v):v)"; }
    set_defaults() { # jar js-object-literal
      req "$1" GET /api/v1/settings >/dev/null
      local body; body=$(node -e "const s=JSON.parse(require('fs').readFileSync('$TMP/body','utf8')).settings;console.log(JSON.stringify({expectedRevision:s.revision,defaults:{...s.defaults,...$2}}))")
      req "$1" PATCH /api/v1/settings "$body"
    }
    feed_of() { req "$A" GET /api/v1/studio >/dev/null; field "d.items.find(i=>i.id==='$1')$2"; }
    wait_done() { # contentId: until the item stops running on its own
      for _ in $(seq 1 150); do
        req "$A" GET /api/v1/studio >/dev/null
        [ "$(field "d.items.find(i=>i.id==='$1').meta.autoRun")" != true ] && return 0
        sleep 2
      done
      return 1
    }
    expect "connect ElevenLabs" 200 "$(req "$A" POST /api/v1/connectors/elevenlabs/connect '{"key":"good-el-key"}')"
    expect "auto publish defaults saved" 200 "$(set_defaults "$A" '{autoApproveScript:false,confirmPost:false,publishAccounts:["acc-ig","acc-tiktok","acc-yt"],tiktokPrivacy:"SELF_ONLY",youtubeMadeForKids:null,publishWhen:"now"}')"
    expect "  made_for_kids stays unanswered" null "$(field 'd.settings.defaults.youtubeMadeForKids')"
    req "$A" POST /api/v1/contents "{\"channelId\":\"$CH\",\"title\":\"Auto satu\"}" >/dev/null; AU=$(field 'd.content.id')
    expect "start automation" 202 "$(req "$A" POST "/api/v1/contents/$AU/advance" '{"auto":true}')"
    expect "  first step is the script" script "$(field 'd.started')"
    wait_stage "$A" "$AU" script_review && ok "stops at script review" || bad "did not reach script review"
    sleep 1
    expect "  says it waits for approval" "Naskah menunggu persetujuanmu." "$(feed_of "$AU" .meta.automationNote)"
    expect "  stays in automation" true "$(feed_of "$AU" .meta.autoRun)"
    expect "approve continues the chain" 200 "$(req "$A" POST "/api/v1/contents/$AU/approve-script")"
    wait_done "$AU" && ok "chain finished" || bad "chain still running"
    req "$A" GET "/api/v1/contents/$AU" >/dev/null
    expect "video done" completed "$(field 'd.content.stage')"
    expect "voice over stored" true "$(field "d.assets.some(a=>a.type==='audio' && a.storageKey.endsWith('.mp3'))")"
    expect "  timed per scene" 2 "$(meta_of audio 'm.sceneSeconds.length')"
    expect "  subtitle cues" true "$(meta_of audio 'm.cues.length>0')"
    expect "render used the voice" true "$(meta_of video 'm.withVoice')"
    VDUR=$(meta_of video 'm.durationSec'); ADUR=$(meta_of audio 'm.durationSec')
    expect "  video follows the voice length" true "$(node -e "console.log(Math.abs($VDUR-$ADUR)<1)")"
    curl -s -o "$TMP/av.mp4" -b "$A" "$BASE/api/v1/contents/$AU/video"
    if command -v ffprobe >/dev/null; then
      expect "  mp4 has an audio track" aac "$(ffprobe -v error -select_streams a:0 -show_entries stream=codec_name -of csv=p=0 "$TMP/av.mp4" | tr -d '\r')"
      FDUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$TMP/av.mp4" | tr -d '\r')
      expect "  mp4 not cut short" true "$(node -e "console.log($FDUR>=$VDUR-0.3)")"
    fi
    expect "published on its own" true "$(feed_of "$AU" ".publication!=null")"
    expect "  to Instagram and TikTok, YouTube skipped" "acc-ig,acc-tiktok" "$(feed_of "$AU" ".publication.targets.map(t=>t.accountId).sort().join(',')")"
    expect "  automation flag cleared" false "$(feed_of "$AU" .meta.autoRun)"
    expect "nothing more to do" 200 "$(req "$A" POST "/api/v1/contents/$AU/advance" '{"auto":true}')"
    expect "  already sent" done "$(field 'd.stopped')"

    echo "== content review: voice over takes, caption, cover"
    mock() { curl -s http://localhost:4999/__stats > "$TMP/body"; }
    mock; expect "voice picked automatically: first Indonesian (own first)" v-own-1 "$(field 'd.lastTts.voice')"
    expect "  delivery style sent as voice settings" 1.1 "$(field 'd.lastTts.settings.speed')"
    req "$A" GET /api/v1/studio >/dev/null
    expect "one take so far" 1 "$(field "d.items.find(i=>i.id==='$AU').voices.length")"
    T1=$(field "d.items.find(i=>i.id==='$AU').voices[0].id")
    expect "  the video uses it" "$T1" "$(field "d.items.find(i=>i.id==='$AU').video.voiceTakeId")"
    expect "take plays" 200 "$(curl -s -o "$TMP/t1.mp3" -w '%{http_code}' -b "$A" "$BASE/api/v1/contents/$AU/audio/$T1")"
    expect "  it is audio" true "$(node -e "const b=require('fs').readFileSync('$TMP/t1.mp3');console.log(b.length>1000)")"
    expect "  range request" 206 "$(curl -s -o /dev/null -w '%{http_code}' -b "$A" -H 'Range: bytes=0-99' "$BASE/api/v1/contents/$AU/audio/$T1")"
    expect "B cannot play A take" 404 "$(curl -s -o /dev/null -w '%{http_code}' -b "$B" "$BASE/api/v1/contents/$AU/audio/$T1")"
    expect "pick a voice and style" 200 "$(req "$A" PATCH "/api/v1/contents/$AU/meta" '{"voStyleId":"vo-calm-ritual","elevenLabsVoiceId":"v-id-1","voiceName":"Andi"}')"
    expect "regenerate voice over" 202 "$(req "$A" POST "/api/v1/contents/$AU/voice")"
    expect "B cannot regenerate" 404 "$(req "$B" POST "/api/v1/contents/$AU/voice")"
    for _ in $(seq 1 30); do req "$A" GET "/api/v1/contents/$AU/production-status" >/dev/null; JS=$(field 'd.job.status'); [ "$JS" = succeeded ] || [ "$JS" = failed ] && break; sleep 0.5; done
    expect "  take finished" succeeded "$JS"
    expect "  finished video keeps its stage" completed "$(field 'd.stage')"
    mock; expect "  with the picked voice" v-id-1 "$(field 'd.lastTts.voice')"
    expect "  and the calm style" 0.9 "$(field 'd.lastTts.settings.speed')"
    expect "two takes, newest selected" "2 true Andi" "$(req "$A" GET "/api/v1/contents/$AU/voices" >/dev/null; field 'd.takes.length + " " + d.takes[0].selected + " " + d.takes[0].voiceName')"
    T2=$(field 'd.takes[0].id')
    req "$A" GET /api/v1/studio >/dev/null
    expect "  video still has the first take" "$T1" "$(field "d.items.find(i=>i.id==='$AU').video.voiceTakeId")"
    expect "select the first take again" 200 "$(req "$A" POST "/api/v1/contents/$AU/voices/$T1/select")"
    expect "  selected" "$T1" "$(req "$A" GET /api/v1/studio >/dev/null; field "d.items.find(i=>i.id==='$AU').voice.id")"
    expect "unknown take refused" 404 "$(req "$A" POST "/api/v1/contents/$AU/voices/nope/select")"
    expect "select the new take" 200 "$(req "$A" POST "/api/v1/contents/$AU/voices/$T2/select")"
    expect "re-render with it" 202 "$(req "$A" POST "/api/v1/contents/$AU/render")"
    for _ in $(seq 1 150); do req "$A" GET "/api/v1/contents/$AU/production-status" >/dev/null; JS=$(field 'd.job.status'); [ "$JS" = succeeded ] || [ "$JS" = failed ] && break; sleep 2; done
    expect "  re-render finished" succeeded "$JS"
    expect "  video now uses the new take" "$T2" "$(req "$A" GET /api/v1/studio >/dev/null; field "d.items.find(i=>i.id==='$AU').video.voiceTakeId")"
    expect "generate caption" 200 "$(req "$A" POST "/api/v1/contents/$AU/caption")"
    expect "  caption returned" true "$(field "d.caption.startsWith('Caption baru')")"
    expect "  hashtags cleaned" "#sejarah #faktaunik" "$(field "d.hashtags.join(' ')")"
    expect "  saved in the publish kit" true "$(req "$A" GET /api/v1/studio >/dev/null; field "d.items.find(i=>i.id==='$AU').meta.publishKit.captionCopy.startsWith('Caption baru')")"
    C1CAP=$(field "d.items.find(i=>i.id==='$AU').meta.publishKit.captionCopy")
    req "$A" POST "/api/v1/contents/$AU/caption" >/dev/null
    expect "  regenerating gives a new one" true "$(field "d.caption !== '$C1CAP'")"
    expect "B cannot caption A item" 404 "$(req "$B" POST "/api/v1/contents/$AU/caption")"
    expect "pick a cover frame" 200 "$(req "$A" PATCH "/api/v1/contents/$AU/meta" '{"coverTimeSec":1.5}')"
    expect "publish with the cover" 202 "$(req "$A" POST "/api/v1/contents/$AU/publish" '{"mode":"now","caption":"x","targets":[{"accountId":"acc-tiktok","privacyLevel":"SELF_ONLY"},{"accountId":"acc-ig"}]}')"
    for _ in $(seq 1 30); do req "$A" GET /api/v1/studio >/dev/null; S=$(field "d.items.find(i=>i.id==='$AU').publication?.status"); [ "$S" = publishing ] || [ "$S" = failed ] && break; sleep 0.5; done
    mock
    expect "  TikTok cover time" 1500 "$(field "d.lastPost.targets.find(t=>t.account_id==='acc-tiktok').options.video_cover_timestamp_ms")"
    expect "  Instagram cover time" 1500 "$(field "d.lastPost.targets.find(t=>t.account_id==='acc-ig').options.thumb_offset_ms")"

    echo "== content review: edit the script, rewrite with a prompt, rebuild"
    expect "empty hook refused" 400 "$(req "$A" PUT "/api/v1/contents/$AU/script" '{"hook":" ","body":"Isi","cta":"Follow"}')"
    expect "B cannot edit A script" 404 "$(req "$B" PUT "/api/v1/contents/$AU/script" '{"hook":"X","body":"Y","cta":"Z"}')"
    V0=$(req "$A" GET "/api/v1/contents/$AU" >/dev/null; field 'd.script.version')
    expect "save an edited script" 200 "$(req "$A" PUT "/api/v1/contents/$AU/script" '{"hook":"Hook baru buatan saya","body":"Isi narasi yang saya edit.","cta":"Ikuti untuk part 2"}')"
    expect "  new version" "$((V0 + 1))" "$(field 'd.script.version')"
    expect "  waits for review again" script_review "$(field 'd.content.stage')"
    req "$A" GET "/api/v1/contents/$AU" >/dev/null
    expect "  text saved" "Hook baru buatan saya|Ikuti untuk part 2" "$(field "d.script.hook + '|' + d.script.cta")"
    expect "  old video kept" true "$(field "d.assets.some(a=>a.type==='video')")"
    expect "  but not publishable until rebuilt" 409 "$(req "$A" POST "/api/v1/contents/$AU/publish" '{"mode":"now","caption":"x","targets":[{"accountId":"acc-ig"}]}')"
    expect "rewrite with a prompt" 202 "$(req "$A" POST "/api/v1/contents/$AU/generate-script" '{"feedback":"buat hook lebih mengejutkan"}')"
    wait_stage "$A" "$AU" script_review && ok "  rewritten script waits for review" || bad "  rewrite did not finish"
    sleep 0.5
    mock; expect "  prompt reached the AI" true "$(field "d.lastScriptPrompt.includes('buat hook lebih mengejutkan')")"
    expect "  the edited script sent as context" true "$(field "d.lastScriptPrompt.includes('Hook: Hook baru buatan saya')")"
    expect "approve and rebuild" 202 "$(req "$A" POST "/api/v1/contents/$AU/advance" '{"auto":true,"approve":true}')"
    expect "  starts with the storyboard" storyboard "$(field 'd.started')"
    wait_done "$AU" && ok "  rebuilt on its own" || bad "  rebuild still running"
    req "$A" GET "/api/v1/contents/$AU" >/dev/null
    expect "  video done again" completed "$(field 'd.content.stage')"
    req "$A" GET /api/v1/studio >/dev/null
    expect "  new voice over take in the new video" true "$(field "(()=>{const i=d.items.find(i=>i.id==='$AU');return i.voices.length>=3 && i.video.voiceTakeId===i.voices[0].id})()")"
    expect "rewrite straight from a finished video" 202 "$(req "$A" POST "/api/v1/contents/$AU/generate-script" '{"feedback":"versi lebih pendek"}')"
    wait_stage "$A" "$AU" script_review && ok "  back to review" || bad "  rewrite from completed did not finish"

    echo "== AI knowledge: editor craft, channel notes, video style"
    expect "channel knowledge saved" 200 "$(req "$A" PATCH "/api/v1/channels/$CH" '{"knowledge":{"audience":"Penonton uji 18-30","tone":"santai pakai kamu","avoid":"kata guys","examples":"Hook contoh: Monas itu bukan emas murni."}}')"
    expect "  returned parsed" "Penonton uji 18-30" "$(field 'd.channel.knowledge.audience')"
    expect "  kept in the list" "kata guys" "$(req "$A" GET /api/v1/channels >/dev/null; field "d.channels.find(c=>c.id==='$CH').knowledge.avoid")"
    LONG=$(node -e "console.log('x'.repeat(3100))")
    expect "too long examples refused" 400 "$(req "$A" PATCH "/api/v1/channels/$CH" "{\"knowledge\":{\"examples\":\"$LONG\"}}")"
    expect "B cannot edit A channel knowledge" 404 "$(req "$B" PATCH "/api/v1/channels/$CH" '{"knowledge":{"audience":"x"}}')"
    req "$A" PATCH "/api/v1/contents/$AU/meta" '{"styleId":"vox-explainer"}' >/dev/null
    expect "rewrite the script" 202 "$(req "$A" POST "/api/v1/contents/$AU/generate-script" '{"feedback":"uji pengetahuan"}')"
    wait_stage "$A" "$AU" script_review >/dev/null; sleep 0.5
    mock
    expect "  editor persona in the system prompt" true "$(field "d.lastSystem.includes('head writer and video editor') && d.lastSystem.includes('Never invent facts')")"
    expect "  script craft rules" true "$(field "d.lastPrompts.script.includes('Script craft') && d.lastPrompts.script.includes('2.5 words per second')")"
    expect "  channel notes" true "$(field "d.lastPrompts.script.includes('Target audience: Penonton uji 18-30') && d.lastPrompts.script.includes('Never do or say: kata guys') && d.lastPrompts.script.includes('Monas itu bukan emas murni')")"
    expect "  template and its skill" true "$(field "d.lastPrompts.script.includes('Video template: Vox Kolase Koran') && d.lastPrompts.script.includes('Template instructions') && d.lastPrompts.script.includes('6-7 beats')")"
    expect "approve" 200 "$(req "$A" POST "/api/v1/contents/$AU/approve-script")"
    expect "storyboard" 202 "$(req "$A" POST "/api/v1/contents/$AU/start-production")"
    wait_stage "$A" "$AU" asset_generating >/dev/null
    mock
    expect "  storyboard craft, style pacing and channel notes" true "$(field "d.lastPrompts.storyboard.includes('Storyboard craft') && d.lastPrompts.storyboard.includes('5.5 seconds per scene') && d.lastPrompts.storyboard.includes('Penonton uji 18-30')")"
    req "$A" POST "/api/v1/contents/$AU/caption" >/dev/null
    mock
    expect "  caption craft and channel notes" true "$(field "d.lastPrompts.caption.includes('Caption craft') && d.lastPrompts.caption.includes('kata guys')")"
    expect "ideas batch" 201 "$(req "$A" POST /api/v1/batches "{\"channelId\":\"$CH\",\"name\":\"Uji pengetahuan\"}")"
    BK=$(field 'd.batch.id')
    expect "  generate ideas" 202 "$(req "$A" POST "/api/v1/batches/$BK/generate-ideas" '{"count":3,"topic":"Monas","styleId":"whiteboard-explainer"}')"
    for _ in $(seq 1 20); do req "$A" GET "/api/v1/batches/$BK" >/dev/null; [ "$(field 'd.batch.status')" = ready ] && break; sleep 0.5; done
    mock
    expect "  idea craft, style and channel notes" true "$(field "d.lastPrompts.ideas.includes('Idea craft') && d.lastPrompts.ideas.includes('Whiteboard Spidol') && d.lastPrompts.ideas.includes('ide-konten-viral') && d.lastPrompts.ideas.includes('Penonton uji 18-30')")"
    expect "channel without notes still works" 201 "$(req "$A" POST /api/v1/channels '{"name":"Kosong"}')"
    expect "  empty knowledge" "{}" "$(field 'JSON.stringify(d.channel.knowledge)')"

    echo "== video templates from skills (upload, zip, GitHub)"
    up() { curl -s -o "$TMP/body" -w '%{http_code}' -b "$1" -c "$1" -H "Origin: $BASE" "${@:3}" "$BASE$2"; }
    expect "no own templates yet" 0 "$(req "$A" GET /api/v1/templates >/dev/null; field 'd.custom.length')"
    printf -- '---\nname: Kisah Kota\ndescription: Cerita kota digambar di papan tulis.\n---\n# Kisah Kota\nPakai spidol dan whiteboard. Tulis 7 beat, tiap beat satu angka bersumber.\n' > "$TMP/SKILL.md"
    expect "upload SKILL.md with an example video" 201 "$(up "$A" /api/v1/templates/upload -F "files=@$TMP/SKILL.md" -F "example=@$TMP/av.mp4;type=video/mp4")"
    TK=$(field 'd.template.id')
    expect "  name from the front matter" "Kisah Kota" "$(field 'd.template.name')"
    expect "  look guessed from the text" whiteboard "$(field 'd.template.look')"
    expect "  example video served" 200 "$(curl -s -o "$TMP/ex.mp4" -w '%{http_code}' -b "$A" "$BASE/api/v1/templates/$TK/example")"
    expect "  it is an mp4" ftyp "$(head -c 8 "$TMP/ex.mp4" | tail -c 4)"
    python3 - "$TMP" <<'PY'
import sys, zipfile
d = sys.argv[1]
with zipfile.ZipFile(f"{d}/skill.zip", "w") as z:
    z.writestr("my-skill/SKILL.md", "---\nname: Zip Skill\n---\n# Zip\nKolase koran ala Vox.")
    z.writestr("my-skill/references/rules.md", "Aturan: hook di bawah 3 detik.")
    z.writestr("my-skill/scripts/run.sh", "rm -rf /")
    z.writestr("my-skill/node_modules/x/README.md", "ignored")
PY
    expect "upload a zipped skill" 201 "$(up "$A" /api/v1/templates/upload -F "files=@$TMP/skill.zip" -F look=vox)"
    TZ=$(field 'd.template.id')
    expect "  text files only, no scripts or node_modules" "SKILL.md,references/rules.md" "$(field "d.template.files.join(',')")"
    expect "  chosen look kept" vox "$(field 'd.template.look')"
    printf 'MZ' > "$TMP/tool.exe"
    expect "binary file refused" 400 "$(up "$A" /api/v1/templates/upload -F "files=@$TMP/tool.exe")"
    expect "no files refused" 400 "$(up "$A" /api/v1/templates/upload -F name=x)"
    expect "import a GitHub repo" 201 "$(req "$A" POST /api/v1/templates/github '{"url":"https://github.com/demo/skills"}')"
    expect "  one template per SKILL.md" "alpha-explainer,beta-whiteboard" "$(field "d.templates.map(t=>t.name).sort().join(',')")"
    expect "  skill text files, not scripts" "SKILL.md,styles/look.md" "$(field "d.templates.find(t=>t.name==='alpha-explainer').files.join(',')")"
    expect "  looks guessed" "vox,whiteboard" "$(field "d.templates.map(t=>t.look).sort().join(',')")"
    expect "  source link kept" "https://github.com/demo/skills/tree/main/skills/alpha" "$(field "d.templates.find(t=>t.name==='alpha-explainer').sourceUrl")"
    expect "import one folder" 201 "$(req "$A" POST /api/v1/templates/github '{"url":"https://github.com/demo/skills/tree/main/skills/beta","look":"biografi"}')"
    expect "  only that skill" "1 biografi" "$(field "d.templates.length + ' ' + d.templates[0].look")"
    expect "missing repo" 404 "$(req "$A" POST /api/v1/templates/github '{"url":"https://github.com/demo/missing"}')"
    expect "not a GitHub url" 400 "$(req "$A" POST /api/v1/templates/github '{"url":"https://gitlab.com/a/b"}')"
    expect "list own templates" 5 "$(req "$A" GET /api/v1/templates >/dev/null; field 'd.custom.length')"
    expect "change the look" vox "$(req "$A" PATCH "/api/v1/templates/$TK" '{"look":"vox"}' >/dev/null; field 'd.template.look')"
    expect "bad look refused" 400 "$(req "$A" PATCH "/api/v1/templates/$TK" '{"look":"neon"}')"
    expect "B sees none" 0 "$(req "$B" GET /api/v1/templates >/dev/null; field 'd.custom.length')"
    expect "B cannot change A template" 404 "$(req "$B" PATCH "/api/v1/templates/$TK" '{"look":"vox"}')"
    expect "B cannot fetch A example" 404 "$(curl -s -o /dev/null -w '%{http_code}' -b "$B" "$BASE/api/v1/templates/$TK/example")"
    req "$A" PATCH "/api/v1/templates/$TK" '{"look":"whiteboard"}' >/dev/null
    expect "use the own template on an item" 200 "$(req "$A" PATCH "/api/v1/contents/$AU/meta" "{\"styleId\":\"$TK\"}")"
    expect "  rewrite with it" 202 "$(req "$A" POST "/api/v1/contents/$AU/generate-script" '{"feedback":"pakai template"}')"
    wait_stage "$A" "$AU" script_review >/dev/null; sleep 0.5
    mock; expect "  its skill reaches the AI" true "$(field "d.lastPrompts.script.includes('Video template: Kisah Kota') && d.lastPrompts.script.includes('Tulis 7 beat')")"
    req "$A" POST "/api/v1/contents/$AU/approve-script" >/dev/null
    req "$A" POST "/api/v1/contents/$AU/start-production" >/dev/null
    wait_stage "$A" "$AU" asset_generating >/dev/null
    expect "  render in its look" 202 "$(req "$A" POST "/api/v1/contents/$AU/render")"
    for _ in $(seq 1 90); do req "$A" GET "/api/v1/contents/$AU/production-status" >/dev/null; JS=$(field 'd.job.status'); [ "$JS" = succeeded ] || [ "$JS" = failed ] && break; sleep 2; done
    expect "  render finished" succeeded "$JS"
    req "$A" GET "/api/v1/contents/$AU" >/dev/null
    expect "  whiteboard look used" whiteboard "$(field "(()=>{const a=d.assets.find(a=>a.type==='video');return JSON.parse(a.metadata).look})()")"
    expect "delete a template" 204 "$(req "$A" DELETE "/api/v1/templates/$TZ")"
    expect "  gone" 404 "$(req "$A" PATCH "/api/v1/templates/$TZ" '{"name":"x"}')"
    expect "deleted template falls back to a built-in" 200 "$(req "$A" DELETE "/api/v1/templates/$TK" >/dev/null; req "$A" PATCH "/api/v1/contents/$AU/meta" '{"x":1}')"

    echo "== automation without approval"
    expect "auto approve on, confirm before posting on" 200 "$(set_defaults "$A" '{autoApproveScript:true,confirmPost:true}')"
    req "$A" POST /api/v1/contents "{\"channelId\":\"$CH\",\"title\":\"Auto dua\"}" >/dev/null; AU2=$(field 'd.content.id')
    expect "start automation" 202 "$(req "$A" POST "/api/v1/contents/$AU2/advance" '{"auto":true}')"
    wait_done "$AU2" && ok "ran without stopping for approval" || bad "chain still running"
    req "$A" GET "/api/v1/contents/$AU2" >/dev/null
    expect "video done" completed "$(field 'd.content.stage')"
    expect "script was approved automatically" approved "$(field 'd.script.status')"
    expect "voice over made" true "$(field "d.assets.some(a=>a.type==='audio')")"
    expect "not posted while confirmation is on" true "$(feed_of "$AU2" ".publication==null")"
    expect "  says why" true "$(feed_of "$AU2" ".meta.automationNote.includes('konfirmasi')")"

    echo "== automation stops on a voice error"
    req "$A" POST /api/v1/contents "{\"channelId\":\"$CH\",\"title\":\"Auto tiga\"}" >/dev/null; AU3=$(field 'd.content.id')
    req "$A" PATCH "/api/v1/contents/$AU3/meta" '{"elevenLabsVoiceId":"v-missing"}' >/dev/null
    expect "start automation" 202 "$(req "$A" POST "/api/v1/contents/$AU3/advance" '{"auto":true}')"
    wait_stage "$A" "$AU3" failed && ok "item fails at the voice step" || bad "voice error did not fail the item"
    req "$A" GET "/api/v1/contents/$AU3/production-status" >/dev/null
    expect "  failed job is the voice" voice "$(field 'd.job.kind')"
    expect "  user-facing reason" VOICE_NOT_FOUND "$(field 'd.job.errorCode')"
    wait_done "$AU3" && ok "  automation stops" || bad "  automation still marked running"
    expect "disconnect ElevenLabs" 200 "$(req "$A" POST /api/v1/connectors/elevenlabs/disconnect)"
    expect "retry with no voice account" 202 "$(req "$A" POST "/api/v1/contents/$AU3/advance" '{"auto":true}')"
    expect "  renders silent instead" render "$(field 'd.started')"
    wait_done "$AU3" && ok "  finished" || bad "  still running"
    req "$A" GET "/api/v1/contents/$AU3" >/dev/null
    expect "  silent video done" false "$(meta_of video 'm.withVoice')"
    set_defaults "$A" '{autoApproveScript:false,confirmPost:true,publishAccounts:[],tiktokPrivacy:null}' >/dev/null
  fi

  echo "== studio feed"
  expect "feed" 200 "$(req "$A" GET /api/v1/studio)"
  expect "idea meta has hook" "Hook line 2" "$(field "d.items.find(i=>i.title==='Idea 2').meta.hook")"
  expect "feed carries the script" Hook "$(field "d.items.find(i=>i.id==='$ID').script.hook")"
  expect "feed carries the storyboard" 2 "$(field "d.items.find(i=>i.id==='$ID').storyboard.scenes.length")"
  expect "batch job state" succeeded "$(field 'd.batch.jobStatus')"
  expect "B feed is empty" 0 "$(req "$B" GET /api/v1/studio >/dev/null; field 'd.items.length')"

  echo "== cancel and retry"
  expect "slow item" 201 "$(req "$A" POST /api/v1/contents "{\"channelId\":\"$CH\",\"title\":\"Slow item\"}")"
  SLOW=$(field 'd.content.id')
  expect "start slow script" 202 "$(req "$A" POST "/api/v1/contents/$SLOW/generate-script")"
  wait_stage "$A" "$SLOW" script_generating && ok "slow job running" || bad "slow job did not start"
  expect "B cannot cancel" 404 "$(req "$B" POST "/api/v1/contents/$SLOW/cancel")"
  expect "cancel" 200 "$(req "$A" POST "/api/v1/contents/$SLOW/cancel")"
  wait_stage "$A" "$SLOW" failed && ok "cancelled item is failed" || bad "cancel did not stop the item"
  sleep 3.5
  req "$A" GET "/api/v1/contents/$SLOW" >/dev/null
  expect "late AI answer discarded" "" "$(field 'd.script?.hook ?? ""')"
  expect "still failed after late answer" failed "$(field 'd.content.stage')"
  expect "retry" 200 "$(req "$A" POST "/api/v1/contents/$SLOW/retry")"
  expect "retry resumes before the script step" idea "$(field 'd.resumedAt')"
  expect "can generate again" 202 "$(req "$A" POST "/api/v1/contents/$SLOW/generate-script")"
  wait_stage "$A" "$SLOW" script_review >/dev/null

  echo "== queue (one job at a time per workspace)"
  jobof() { req "$A" GET "/api/v1/contents/$1/production-status" >/dev/null; field "d.job.$2"; }
  req "$A" POST /api/v1/contents "{\"channelId\":\"$CH\",\"title\":\"Slow queue one\"}" >/dev/null; Q1=$(field 'd.content.id')
  req "$A" POST /api/v1/contents "{\"channelId\":\"$CH\",\"title\":\"Slow queue two\"}" >/dev/null; Q2=$(field 'd.content.id')
  req "$A" POST /api/v1/contents "{\"channelId\":\"$CH\",\"title\":\"Slow queue three\"}" >/dev/null; Q3=$(field 'd.content.id')
  expect "start one" 202 "$(req "$A" POST "/api/v1/contents/$Q1/generate-script")"
  expect "start two" 202 "$(req "$A" POST "/api/v1/contents/$Q2/generate-script")"
  expect "start three" 202 "$(req "$A" POST "/api/v1/contents/$Q3/generate-script")"
  expect "first runs" running "$(jobof "$Q1" status)"
  expect "second waits" queued "$(jobof "$Q2" status)"
  expect "third waits" queued "$(jobof "$Q3" status)"
  expect "cancel the running one" 200 "$(req "$A" POST "/api/v1/contents/$Q1/cancel")"
  for _ in $(seq 1 10); do [ "$(jobof "$Q2" status)" = running ] && break; sleep 0.3; done
  expect "next starts after a cancel" running "$(jobof "$Q2" status)"
  expect "third still waits" queued "$(jobof "$Q3" status)"
  wait_stage "$A" "$Q2" script_review && ok "second finished" || bad "second did not finish"
  wait_stage "$A" "$Q3" script_review && ok "third finished" || bad "third did not finish"
  END2=$(jobof "$Q2" completedAt); START3=$(jobof "$Q3" startedAt)
  [ -n "$END2" ] && [ -n "$START3" ] && [ "$START3" -ge "$END2" ] && ok "third started after second ended" || bad "jobs overlapped (end2=$END2 start3=$START3)"
  expect "first stays cancelled" failed "$(req "$A" GET "/api/v1/contents/$Q1" >/dev/null; field 'd.content.stage')"
fi

echo "== meta and default channel"
expect "patch meta" 200 "$(req "$A" PATCH "/api/v1/contents/$C1/meta" '{"styleId":"pov-story","queued":true}')"
expect "meta saved" pov-story "$(field 'd.meta.styleId')"
expect "meta merges" true "$(req "$A" PATCH "/api/v1/contents/$C1/meta" '{"approved":true}' >/dev/null; field 'd.meta.queued')"
expect "null removes a key" "" "$(req "$A" PATCH "/api/v1/contents/$C1/meta" '{"styleId":null}' >/dev/null; field 'd.meta.styleId ?? ""')"
expect "meta must be an object" 400 "$(req "$A" PATCH "/api/v1/contents/$C1/meta" '[1,2]')"
expect "B cannot patch A meta" 404 "$(req "$B" PATCH "/api/v1/contents/$C1/meta" '{"x":1}')"
expect "cancel without a job" 409 "$(req "$A" POST "/api/v1/contents/$C1/cancel")"
expect "batch on default channel" 201 "$(req "$B" POST /api/v1/batches '{"name":"No channel given"}')"
expect "default channel created" "Channel utama" "$(req "$B" GET /api/v1/channels >/dev/null; field 'd.channels[0].name')"

echo "== delete"
expect "delete content" 204 "$(req "$A" DELETE "/api/v1/contents/$C1")"
expect "deleted is gone" 404 "$(req "$A" GET "/api/v1/contents/$C1")"
expect "delete channel" 204 "$(req "$A" DELETE "/api/v1/channels/$CH")"

echo; echo "passed $PASS, failed $FAIL"
[ "$FAIL" = 0 ]

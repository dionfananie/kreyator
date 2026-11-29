# Kreyator: Development Plan

| Field | Value |
|---|---|
| Repo | `~/kreyator` (WSL Ubuntu-22.04) · GitHub `dionfananie/kreyator` |
| Date | 2026-11-18 |
| Status | Draft, scaffold stage |
| Source of truth | `docs/PRD.md` (v0.5), `docs/LLD-D1.md`, `docs/USE-CASES.md` |

Kreyator is the app the PRD describes: idea, script, assets, render, publish for short-form vertical video. First real pipeline: the Indonesian faceless channel "bang oppia". This file is the build plan; product scope and acceptance criteria live in `docs/`.

> Written under the repo's installed skills (`.agents/skills/`): antislop (+ code/ui/copywriting/layoutmobile/human) and clean-code-repository. Apply them to every code and copy change here.

---

## 1. Current state of the repo

A fresh starter, not yet the product:

- **Frontend/host:** React 19 + **React Router 7 (framework/SSR mode)** on **Cloudflare Workers**, bundled with **Rsbuild** (migrated from Vite in commit `300a1d9`). Tailwind v4 via PostCSS.
- **Routes:** only `app/routes/home.tsx` (the template welcome screen).
- **Backend:** none yet. `server/index.ts` is the RR7 request handler; no `/api/v1`, no D1 binding, no auth.
- **Config:** `wrangler.json` has no `d1_databases`, `r2_buckets`, `queues`, or secrets, only a demo `vars` value.
- **UI kit:** no `components.json`, no shadcn/ui, no Aceternity yet (PRD §9.1 chose them).
- **Skills present:** `.agents/skills/` holds `antislop`, `antislop-code`, `antislop-ui`, `antislop-copywriting`, `antislop-layoutmobile`, `antislop-human`, and `clean-code-repository` (locked in `skills-lock.json`). No agent definition file (`AGENTS.md`/`CLAUDE.md`) exists yet.

**Implication:** this plan takes the scaffold from a template to the PRD P0 MVP. It does not re-open stack decisions already settled; it records them and the few still open.

### Decisions this repo already settles

- **Meta-framework** (LLD §7 open item): React Router 7 on Workers, not a plain Vite SPA and not Next.js. One Worker serves both SSR HTML and the `/api/v1` JSON API.
- **Build tool:** Rsbuild.
- **Backend runtime / metadata DB:** Cloudflare Workers + D1 (LLD D1).
- **AI credentials (2026-11-19, final):** no local runner and no vendor CLI or subscription login. Claude and ChatGPT cannot use a subscription from a web app (Anthropic does not allow third-party apps to offer Claude.ai login; the OpenAI Agents SDK takes API keys only), and the Agent SDK cannot run in a Worker. So every LLM and ElevenLabs uses a **product key** kept as a Worker secret and called over REST; "Connect" only switches the feature on for the user and meters usage against a quota (Phase 4). Tebar posts to the user's own accounts, so its key is the user's, stored AES-GCM encrypted. See README "Connectors".
- **Auth:** Better Auth with Google sign-in, sessions in D1.
- **Content OS architecture (2026-11-19):** adopted as the target shape, mapped onto this repo in `docs/ARCHITECTURE.md`. Hono for the new `/api/v1` content API, Drizzle (typed queries over hand-written SQL migrations) for the content tables, Zod for input and AI output, Cloudflare Workflows for long jobs. Queues stay deferred until bulk throughput needs them. The `apps/` + `packages/` split is not adopted; the same boundaries live inside `server/`.

### Decisions still open (block the phases noted)

| Decision | Needed before | Draft lean |
|---|---|---|
| Object storage + job queue | Phase 3 (assets/render) | Cloudflare R2 + Queues (confirm cost/limits in HLD) |
| Direct social OAuth vs Tebar adapter | Phase 6 (publish) | Confirm; Tebar already works for the manual pipeline |
| Which AI providers can be truly connected, and which stay behind a Connect button | Phase 4 (AI) | Keys are product-managed, so Connect is real OAuth only where the provider lets a third party act on the user's account. Social platforms allow that (Phase 6). LLM and TTS APIs mostly do not: their OAuth would still bill our project, so Connect there is product UX plus a per-user quota. Confirm per provider before Phase 4. |
| Render runtime | Phase 5 | Not in a Worker (see §4) |

---

## 2. Architecture shape (target)

```
Browser (RR7 SSR UI, shadcn + Aceternity)
        |  HTTPS, same origin
        v
Cloudflare Worker -- SSR (loaders/actions)
        |            \_ /api/v1/* JSON API
        |- D1 (relational metadata: projects, scenes, facts, jobs...)
        |- R2 (media bytes: audio, images, MP4)    [candidate]
        \- Queues -> consumers (AI, publish)         [candidate]
                        |
                        \- Render runner (separate machine, NOT the Worker)
```

Rules carried from LLD:
- **Async everything.** No Worker request stays open for generation/render/publish. Create a durable job row, return `202 {jobId}`, update state asynchronously.
- **Media never in D1.** D1 holds IDs, metadata, and object references only.
- **Providers behind adapters** (LLM, TTS, image, stock, social). Normalize their errors.
- **Server enforces all rules** (fact verification, staleness, readiness, usage limits, TikTok privacy). The UI only reflects them.

---

## 3. Module layout to grow into

Frontend (`app/`), per LLD §3.2. Route files stay thin, logic sits in features:

```
app/
  routes/            # RR7 route modules (loaders/actions call the API layer)
  features/          # channels, ideas, research, scripts, assets, voiceover,
                     # editor, renders, publishing, analytics, integrations, usage
  shared/            # api client, auth guards, ui primitives, design tokens
  components/ui/      # shadcn + Aceternity (copied in, editable)
```

Backend (`server/` or `worker/`), per LLD §4.1:

```
worker/
  index.ts           # fetch dispatcher + middleware (also mounts SSR)
  routes/            # HTTP parse/validate/map for /api/v1
  auth/              # session + workspace authorization
  features/          # channels, ideas, research, projects, scripts, assets,
                     # jobs, publishing, analytics, usage
  domain/            # state machines, readiness, staleness, policies
  repositories/      # D1 queries, one owner per table
  providers/         # llm/ tts/ image/ stock/ social/
  storage/           # R2 adapter
  queue/             # producer, consumers, retry/outbox
  security/          # token encryption, webhook signatures
migrations/          # append-only numbered D1 SQL
```

---

## 4. Rendering (the one part that cannot run in a Worker)

Video render needs a headless browser plus ffmpeg, heavy CPU, and minutes of runtime, which is past Worker limits. Render runs as a job dispatched from the queue to a separate render runner, with output stored in R2. The reusable render module already prototyped lives at `C:\Users\Dion\OpenBot\Shared\group-c-render\module` (DOM-derived layer export, a Node compositor, ffmpeg, and an SSIM QA gate). Runner options to decide in HLD: Cloudflare Containers, a VPS/Fly.io box, or Remotion on AWS Lambda. The Worker only enqueues, tracks job state, and reads the finished MP4 from R2.

Preview is the opposite case: it runs in the browser, because the scene graph renders the preview live. Preview is the render source, so what the user sees matches the final MP4.

---

## 5. Phased build

Durations assume a small team; platform review time is outside our control. Phases follow LLD §8.

### Phase 0: Foundations and cleanup (about 1 wk)
- [ ] Replace the template README/home with a real app shell; set app metadata, favicon, fonts.
- [ ] Add `components.json`; install shadcn/ui base and wire the Aceternity registry (`@aceternity` via shadcn MCP). Port the Product Designer prototype tokens (`Shared/Design/alur-studio-aceternity-src`) into Tailwind theme / CSS variables.
- [ ] Lint, format, and typecheck gates in `npm run check`; CI on GitHub.
- [ ] **Start platform app reviews now** (TikTok Content Posting, Meta IG + FB, YouTube Data API). These are on the critical path and gate public publishing.

### Phase 1: Auth, D1, Settings, connectors (see `plan-phase-1.md`, partly superseded)
- [x] Better Auth (Google), HttpOnly session cookie, `GET /api/v1/me`.
- [x] D1 binding and migrations `0001_auth`, `0002_app` (`workspaces, workspace_members, channels, projects, user_settings`; `0004_server_connectors` replaces the runner tables with `connector_status` and `connector_secrets`, `0005` adds `tested_at`).
- [x] Authorization boundary: every query scoped to the session user or workspace; tested with two users.
- [x] Typed API client in `app/shared/api.ts`; loading, error, and saving states in Settings.
- [x] Settings saved per user: AI models, Connector (LLMs, ElevenLabs, Tebar), Project defaults, Profile and account. Notifications and direct posting stay "Coming soon"; Usage keeps sample meters until Phase 4.
- [x] Connectors on the server (`server/providers`, `server/repositories/connectors.ts`): connect, test (real call, 10 s cooldown), disconnect. The runner CLI was built and then removed on 2026-11-19.
- [ ] Google OAuth client from the owner; production secrets and deploy.

Moved to Phase 2 (needs real projects):
- [ ] Dashboard, channel, and project-shell routes (the 5-step frame from LLD §3.1), with thin screens.
- [ ] Projects list screen (grid/list) with status filters and counts (Draf, Sedang dibuat, Terjadwal, Tayang, Gagal), search, sort, a 9:16 preview card, live render progress, an error state with Retry, a row menu (Open, Duplicate, Rename, Delete with confirm), and an empty state. Open loads the project into the dashboard; a finished video is inserted or updated in this list automatically. This needs `projects` to carry status, progress, current step, and last error (progress/step/error derived from the active job, not stored twice).

### Phase 2: Ideation, facts, script/storyboard (D1 only, no media) (about 2 to 3 wk)

Backend done (2026-11-19, `docs/ARCHITECTURE.md`; checked by `scripts/smoke-content.sh` against a mock AI):
- [x] Migration `0003_content_pipeline`: `content_batches, scripts, assets, production_jobs`, plus `stage` on `projects` and brief fields on `channels`.
- [x] Hono content API: channels, contents, batches, generate ideas/scripts, approve, start storyboard, retry, SSE status.
- [x] Status machine with controlled transitions, workspace isolation, `expectedRevision`, one active job per item.
- [x] `AIProvider` interface plus OpenRouter adapter; Zod-validated ideas, script, and storyboard.
- [x] `ContentWorkflow` bound in `wrangler.json`; `npm run dev` runs the same code without the binding.
- [ ] Set the provider secrets in production (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `DEEPSEEK_API_KEY`, `ZAI_API_KEY`, `ELEVENLABS_API_KEY`, `CONNECTOR_ENCRYPTION_KEY`), then run one real generation. The Settings model picker still shows labels only; generation uses the default models in `server/providers/index.ts`.
- [x] Studio screens on real data (2026-11-28): Ideas creates a batch and an idea job; queued ideas, Start (script, then storyboard after approval), script approval on OK, Stop (cancel), Retry, delete, and per-item styles, VO, and publish options saved to `projects.meta` (migration `0006`). Live status by polling `GET /studio` while a job runs.
- [x] Render (2026-11-28, pulled forward from Phase 5): storyboard to HTML motion piece (`server/render/piece.ts`, one palette per video style) to silent MP4 in the `RenderContainer` Cloudflare Container (`render/`), stored in R2 `kreyator-media`; `POST /contents/:id/render`, `GET /contents/:id/video` with Range; QA gate decides `completed` or `revision_required`; Content Review plays the real MP4. Verified locally with the same image under Docker. Not deployed yet.
- [x] Voice over and full automation (2026-11-29, pulled forward from Phase 4): `voice` job (ElevenLabs TTS with timestamps from the user's account, migration `0011`) stores the MP3 in R2 with scene seconds and word cues; render follows the voice and muxes it; `POST /contents/:id/advance` plus the chain run script → storyboard → voice → render → publish; Settings Automation card (auto approve script, auto publish accounts, TikTok privacy, YouTube made-for-kids, now or default time). Checked with the mock in `scripts/smoke-content.sh`. Not yet checked with a real ElevenLabs account: REST TTS may refuse an OAuth token, and then the item shows "use an API key".
- [ ] Channel and batch management screens (today every batch goes to an auto-created "Channel utama").
- [ ] Research step (`researching`, `researched`) and the fact table below.

Remaining from the original list:
- [ ] Migrations: `ideas, facts, scripts, scenes, artifacts, jobs`.
- [ ] Ideation: `POST idea-generations` returns `202 {jobId}`; idea board (Backlog, In production, Scheduled, Published); edit, tag, vote.
- [ ] Research and facts: claim, value, unit, period, source, date, verified; Fact/Simulation/Opinion labels; simulations store their formula.
- [ ] Script and scenes editor: per-scene narration, on-screen text, visual description, duration; regenerate one scene.
- [ ] **Staleness engine** (LLD §4.4): fact/script/scene edits mark downstream artifacts stale; readiness computed server-side.
- [ ] First AI provider adapter (LLM) behind `providers/llm/`.

### Phase 3: Object storage and the first async job slice (about 1 to 2 wk)
- [ ] Confirm R2 + Queues; add bindings; outbox fallback when enqueue fails.
- [ ] Upload authorization flow (`POST asset-uploads`): short-lived keys, type/size/duration limits, post-upload validation.
- [ ] Job state machine end to end (queued, running, succeeded/failed/cancelled) with attempts, idempotency key, and sanitized errors; UI job status plus safe retries.
- [ ] Model the "create video" job as weighted stages so the UI can show a global percentage, per-stage sub-progress, and an ETA (designer spec): script 10%, visuals per scene 35%, VO 15%, subtitles 10%, render MP4 1080x1920 20%, publish/schedule per platform 10%. Each stage reports sub-progress (scene x/n, frame x/total, platform x/n) and must be resumable from the failed stage, not restarted from zero. Expose a Cancel action.

### Phase 4: Voice and assets (about 2 wk)
- [ ] Provider connect layer for AI (LLM, TTS, image): one Connect action per provider, credentials stored server-side only, a single adapter interface. No key entry field in any screen.
- [ ] Usage metering and per-user quota per provider (`usage_events` plus a monthly aggregate): meter in Settings, warning at 75%, hard stop with a named action when exhausted. A rejected product key cannot be fixed by the user, so a 401 raises an internal alert instead of a user task.
- [ ] TTS adapter (ElevenLabs) per scene; voice choice, speed, regenerate; pronunciation dictionary per channel.
- [ ] VO Library screen and a `voices` table: ElevenLabs voices (locked until connected) plus the user's own VO (validated upload, record), sample playback, favorite, a default voice for new projects, "used in N projects", rename/delete for own VO, filters (source, voice type, search), and a storage-quota meter. Fields: `source`, `byte_size`, `favorite`, `is_default`, `usage_count`.
- [ ] Stock search plus AI image generation per scene; store license/source per asset (`AS-8`).
- [ ] Background music (licensed), auto-ducked; auto subtitles with word timing; re-sync scene timings to the final VO (`PL-3`).

### Phase 5: Editor and render (about 2 wk)
- [ ] Scene editor: reorder, swap visual, trim, duration; caption styles; brand kit (logo, fonts, intro/outro); live browser preview.
- [ ] Render job to the render runner (§4) to MP4 1080x1920 in R2; progress plus done notification; render-readiness gate (facts verified, CTA present, safe-area and subtitle-zone checks).
- [ ] Wire in the `group-c-render` module as the runner's core; keep its SSIM QA gate.

### Phase 6: Publish and schedule (about 2 wk, gated by platform reviews)
- [ ] Decide direct OAuth vs Tebar; connect accounts (state + PKCE, encrypted tokens, never to the browser).
- [ ] Publish dialog: per-platform caption/title/hashtags, cover, privacy; AI captions within each platform's limits.
- [ ] Pre-publish validation plus explicit final confirmation listing every account, caption, privacy, media, and schedule. **TikTok privacy is never defaulted.**
- [ ] Publish job per target account; idempotency key; retry only failed targets; status per platform; token-refresh warnings.
- [ ] Publish now and scheduled (Asia/Jakarta default; store UTC); calendar view.

### Phase 7: Usage limits, hardening, beta (about 1 to 2 wk)
- [ ] Usage ledger plus a visible meter; block before unapproved paid usage (`BL-2`, `NFR-15`).
- [ ] NFR pass: observability and correlation IDs, backups (RPO 24h / RTO 8h targets), accessibility (WCAG 2.1 AA), a security review of tokens and secrets.
- [ ] Private beta on the "bang oppia" pipeline end to end.

Later (P1/P2): review and approval plus roles, analytics, other aspect ratios, asset library, billing, AI video and avatars, more platforms, mobile.

---

## 6. Cross-cutting requirements (apply every phase)

- **Idempotency** on create-job and publish; **If-Match/expectedRevision** on edits (409 `REVISION_CONFLICT`, then reload and offer a safe merge).
- **Stable error codes**: `{ error: { code, message, fieldErrors, retryable }, requestId }`.
- **Every schema change is a new numbered migration**, never an edit to an applied one.
- **Secrets stay server-side**: never in browser storage, logs, query strings, or analytics; never send social tokens to AI providers.
- **Accessibility and reduced motion** on every component, including Aceternity ones; motion only on low-frequency screens.
- **i18n**: Indonesian plus Asia/Jakarta default; store UTC, display local.
- **Provider error mapping**: translate every provider/platform failure into a named action the user can take, not a raw message. Minimum set from the designer spec: a rejected provider key (401) is our fault, not the user's, so it raises an internal alert and shows "Coba lagi" instead of asking the user to update a key; AI timeout offers "Coba lagi" or "Pakai LLM lain"; quota exhausted is surfaced against usage limits; render fails at a stage offers "Coba lagi dari langkah ini", "Ganti suara", or "Batalkan"; a partial publish shows per-platform status with "Hubungkan ulang" + "Kirim ulang" for expired tokens. Upload validation rejects non-audio or files over 25 MB with a clear reason.
- **UI states**: every screen defines loading (page skeleton, AI-working skeletons, custom-template preview generating, key check) and error states, mirroring the Product Designer prototype.
- **Skills**: run the repo's antislop and clean-code-repository skills on code and copy before each commit.

## 7. Definition of done per vertical slice

A feature is done when its API endpoint is validated, authorized, and revisioned; its D1 migration applies to a clean database; its domain rule is enforced server-side, not only in the UI; job states and retries are correct where the work is async; the UI has loading, empty, ready, saving, failed, and stale states; staleness is wired for any artifact it produces; and tests cover cross-workspace access plus the happy path and one failure path.

## 8. Immediate next actions

1. Confirm the render host (a Node machine such as a VPS or Cloudflare Container; the Phase 1 runner no longer exists).
2. Phase 0 cleanup, shadcn/Aceternity wiring, and the token port from the designer prototype.
3. Add the D1 binding plus the first migration (`users` through `projects`) and the workspace authorization boundary.
4. Kick off TikTok, Meta, and YouTube app reviews in parallel.

## References

- `docs/PRD.md`, `docs/LLD-D1.md`, `docs/USE-CASES.md`
- Designer prototype: `C:\Users\Dion\OpenBot\Shared\Design\alur-studio-aceternity-src`
- Render module: `C:\Users\Dion\OpenBot\Shared\group-c-render\module`
- [React Router on Cloudflare](https://developers.cloudflare.com/workers/framework-guides/web-apps/react-router/) · [D1 Worker API](https://developers.cloudflare.com/d1/worker-api/) · [D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/) · [Aceternity CLI/MCP](https://ui.aceternity.com/docs/cli)

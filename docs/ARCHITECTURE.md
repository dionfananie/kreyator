# Kreyator: Architecture

Kreyator follows the Content OS architecture: a simple modular monolith on Cloudflare, with a durable workflow for long jobs, an AI layer behind one interface, and a human approval step before expensive work. This file records how that design maps onto this repo. `plan.md` holds the schedule; this file holds the shape.

## Shape

```mermaid
flowchart TD
    User[User] --> Web[React Router 7 UI]
    Web --> Edge[Cloudflare Worker]
    Edge --> Hono[Hono API /api/v1]
    Edge --> RR[React Router loaders and older routes]
    Hono --> DB[(D1 via Drizzle)]
    Hono --> WF[Cloudflare Workflows]
    WF --> AI[AIProvider: OpenRouter]
    WF --> DB
    WF -.later.-> R2[(R2 media)]
    WF -.later.-> Media[TTS, image, render providers]
```

One Worker serves the pages and the API. Long work (ideas, scripts, storyboards) never runs inside a request: the API creates a `production_jobs` row, starts a Workflow instance, and answers `202 {jobId}`. The UI follows progress through `GET /contents/:id/events` (Server-Sent Events) or `production-status`.

## What was adopted, adapted, or deferred

| Content OS | In Kreyator | Why |
|---|---|---|
| React + Vite | React Router 7 (SSR) built with Rsbuild | Already in the repo and settled in `plan.md` |
| Tailwind + shadcn/ui | Same, plus Aceternity components | Unchanged |
| Hono API | Adopted. `server/api/app.ts`, mounted through `app/routes/api.v1.catchall.ts` | New content API. Older routes (`me`, `settings`) stay React Router resource routes and win over the catch-all |
| D1 | Adopted | Unchanged |
| Drizzle ORM | Adopted for the content tables (`server/db/schema.ts`). Migrations stay hand-written SQL in `migrations/` | The SQL files are the source of truth; Drizzle only types the queries. Auth, settings, and connector repositories keep their prepared statements |
| Zod | Adopted for request bodies and every AI answer (`server/ai/tasks.ts`) | An AI answer is parsed and validated before it is stored or passed on |
| Cloudflare Workflows | Adopted. `ContentWorkflow` runs one job per instance. Without the binding (`npm run dev`), `dispatchJob` runs the same code in the background | Same code path, so tests exercise it |
| Cloudflare Queues | Deferred | Needed only when bulk throughput requires it. Batch scripts already fan out as one job per item |
| R2 | Adopted for rendered MP4s (`MEDIA`, bucket `kreyator-media`) | Audio and images follow with voice over and visuals |
| `apps/` and `packages/` monorepo | Not adopted. Same boundaries inside `server/` | One deployable, one `package.json`. The folders below map one to one |
| Realtime SSE | Adopted | `GET /contents/:id/events` |
| MCP | Not used | Optional, not needed for the app |

Credentials are a Kreyator decision, not part of Content OS: LLM and ElevenLabs calls use server-side product keys, with no key entry in any screen. Tebar is the exception, since it posts to the user's own accounts: its key is the user's, stored encrypted. There is no local runner (see `plan.md`, "AI credentials").

## Vocabulary

Content OS and Kreyator name two things differently. The tables keep the Kreyator names so the existing Projects list and Settings keep working.

| Content OS | Kreyator table | Meaning |
|---|---|---|
| Project | `channels` | A content project or channel (name, description, platform, content style) |
| Content | `projects` | One video. `stage` is the pipeline status; `status` is the coarse value the Projects list shows |
| Content batch | `content_batches` | A group made together |
| Script | `scripts` | Versioned hook, body, CTA |
| Assets | `assets` | Storyboard now; media later |
| Production job | `production_jobs` | One run of one segment (`ideas`, `script`, `storyboard`) |

API paths use Kreyator's names: `/channels`, `/contents`, `/batches`.

## Module map

```text
app/routes/api.v1.catchall.ts   forwards /api/v1/* to Hono
server/
  api/app.ts                    Hono routes: parse, authorize, call a repository, return JSON
  auth.ts, guard.ts, http.ts    sessions, same-origin check, stable error shape
  domain/content-status.ts      stages, allowed transitions, retry target
  ai/provider.ts                AIProvider interface, OpenRouterProvider
  ai/tasks.ts                   ideas, script, storyboard prompts + Zod validation
  pipeline.ts                   runJob (one function per job kind) and dispatchJob
  workflows/content-workflow.ts Cloudflare Workflow wrapper around runJob
  repositories/content.ts       workspace-scoped queries for the content tables
  db/schema.ts                  Drizzle table types
migrations/0003_content_pipeline.sql
```

## Rules the backend enforces

- Stage changes go through `moveStage`, which rejects any move `content-status.ts` does not allow (`409 INVALID_TRANSITION`).
- Every query filters by the viewer's workspace. A row from another workspace reads as `404`.
- Edits carry `expectedRevision`; a stale one gets `409 REVISION_CONFLICT`.
- One active job per content item (`409 JOB_ACTIVE`).
- Script, storyboard and render jobs run one at a time per workspace (`pumpQueue` in `server/pipeline.ts`). Bulk automation queues them; each starts when the previous one ends, fails or is cancelled, so renders never compete for the render machine. A running job older than 15 minutes no longer holds the queue. Ideas and publish jobs start right away.
- Approval is explicit. A script must be approved before the storyboard job runs (`409 SCRIPT_NOT_APPROVED`).
- A failed job marks the item `failed` and records where. `POST /contents/:id/retry` resumes at that stage. One failed item never blocks the rest of a batch.
- If no AI key is configured, generation answers `503 AI_NOT_CONFIGURED` before creating a job.

## Pipeline status

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> idea
    idea --> script_generating
    draft --> script_generating
    script_generating --> script_review
    script_review --> script_generating: revise
    script_review --> script_approved: approve
    script_approved --> storyboard_generating
    storyboard_generating --> asset_generating
    asset_generating --> voice_generating: later phases
    voice_generating --> rendering
    rendering --> quality_check
    quality_check --> completed
    quality_check --> revision_required
    revision_required --> rendering
    revision_required --> script_generating
    completed --> revision_required
    state "any stage" as any
    any --> failed
    failed --> any: retry
```

`researching` and `researched` exist in the status list for the research step, which is not built yet. Stages from `asset_generating` onward need media providers (Phases 3 to 5). An item that finishes its storyboard waits at `asset_generating`.

## Endpoints (current)

| Method and path | Result |
|---|---|
| `GET/POST /channels`, `GET/PATCH/DELETE /channels/:id` | Channel CRUD |
| `GET/POST /contents` (filters `channelId`, `batchId`, `stage`), `GET/PATCH/DELETE /contents/:id` | Content CRUD; `GET` returns the latest script and assets |
| `POST /batches`, `GET /batches/:id` | Create a batch (without `channelId` it goes to the workspace's first channel, created on first use); read it with its items |
| `POST /batches/:id/generate-ideas` | `202 {jobId}`; creates items at `idea` |
| `POST /batches/:id/generate-scripts` | `202 {jobIds}`; one job per idea |
| `POST /contents/:id/generate-script` | `202 {jobId}`; also used to revise with `feedback` |
| `POST /contents/:id/approve-script` | Moves to `script_approved` |
| `POST /contents/:id/start-production` | `202 {jobId}`; runs the storyboard |
| `POST /contents/:id/retry` | Resumes a failed item at the waiting stage before the step that failed (`script_generating` resumes at `idea`, `storyboard_generating` at `script_approved`) |
| `POST /contents/:id/render` | `202 {jobId}`; MP4 from the storyboard in the render Container, stored in R2. With a voice over asset the scenes follow the voice timing, word cues become subtitles, and the voice is muxed in (padded, never cutting the video); without one the MP4 is silent. Allowed from `asset_generating`, `voice_ready`, `completed` (re-render) and `revision_required` |
| `GET /voices` | Voices of the user's ElevenLabs account fit for Indonesian narration: Indonesian (verified language, label or accent) or the user's own (`is_owner`). Stock English voices are left out; there is no built-in voice list |
| `POST /contents/:id/voice`, `GET /contents/:id/voices`, `POST /contents/:id/voices/:takeId/select`, `GET /contents/:id/audio/:takeId` | Voice over takes: each run adds a take (up to 6, older ones removed from R2) and selects it; the VO style sets ElevenLabs `voice_settings`; with no voice picked, the first Indonesian voice is used. A take made for a finished video keeps the stage; the video records `voiceTakeId`, and Content Review offers a re-render when the selected take differs |
| Video templates (`app/features/studio/presets.ts`, `server/templates.ts`) | Built-in templates are the Kreyator skills (biografi-explainer, vox-explainer, whiteboard-explainer from github.com/dionfananie/kreyator-explainer), each with its skill rules for the AI, a render look (`biografi`, `vox`, `whiteboard` in `server/render/piece.ts`) and a real example video in `public/templates/`. Users add templates from a skill: `POST /templates/upload` (multipart: SKILL.md, .md/.txt, or a .zip; optional example MP4), `POST /templates/github {url}` (public repo or folder, one template per SKILL.md, max 10), `PATCH /templates/:id`, `PUT /templates/:id/example`, `DELETE /templates/:id` (migration `0013`). Only the skill text is stored and given to the AI; skill scripts are never run. An item's `meta.styleId` names its template; unknown ids fall back to the first built-in |
| AI knowledge (`server/ai/knowledge.ts`) | Every generation step gets the built-in editor craft (system persona plus idea, script, storyboard and caption rules), the channel's notes (`channels.knowledge`, migration `0012`, edited in Settings → Channel & AI via `PATCH /channels/:id {knowledge}`), and the item's video style (`aiPromptDirective` and pacing). Channel notes override the general rules |
| `PUT /contents/:id/script` | Saves the user's edit (`hook`, `body`, `cta`) as a new script version waiting for review. From a later waiting stage (`script_approved` through `completed`) the item goes back to `script_review`; the old video stays but cannot be published until "approve and rebuild" (`/advance {auto, approve}`) makes storyboard, voice over and video again. `generate-script` with `feedback` (the prompt) is allowed from the same stages and sends the current script to the AI as context |
| `POST /contents/:id/caption` | New caption and hashtags from the connected LLM, saved into `meta.publishKit` |
| `meta.coverTimeSec` | Cover frame picked from the rendered video; publish sends it as TikTok `video_cover_timestamp_ms` and Instagram `thumb_offset_ms` |
| `POST /contents/:id/advance` | Starts the item's next step (`server/automation.ts`): script, approval, storyboard, voice over (when the user's ElevenLabs is linked), render, publish. Body `{auto, approve}`. `auto` sets `meta.autoRun`: after each finished job the chain queues the next one. It stops at script review unless Settings `autoApproveScript` is on, and it publishes only when `confirmPost` is off and `publishAccounts` are set. TikTok privacy and YouTube made-for-kids come only from the user's saved answers; a platform without one is skipped. `automationNote` says why a run stopped |
| `GET /contents/:id/video` | The rendered MP4, workspace-checked, with Range support (`?download=1` for a file download) |
| `POST /contents/:id/cancel` | Stops the active job; the item becomes `failed` at that stage, and a late AI answer is discarded |
| `PATCH /contents/:id/meta` | Studio settings of one item (styles, VO, publish options, queue flag), merged key by key; `null` removes a key |
| `GET /studio` | One read for the studio screens: every item with its latest script, storyboard and job, plus the latest batch and its idea job |
| `GET /contents/:id/production-status`, `GET /contents/:id/events`, `GET /jobs/:id/status` | Status, SSE stream, job |

## Config

| Name | Kind | Purpose |
|---|---|---|
| `DB` | D1 binding | Metadata |
| `CONTENT_WORKFLOW` | Workflows binding | Long jobs (absent in `npm run dev`) |
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `DEEPSEEK_API_KEY`, `ZAI_API_KEY`, `ELEVENLABS_API_KEY` | secrets | Product keys, one per connector. Set with `wrangler secret put` |
| `CONNECTOR_ENCRYPTION_KEY` | secret | Derives the AES-GCM key that protects users' own keys (Tebar) |
| `PROVIDER_BASE_URL` | var, tests only | Points every provider at `scripts/mock-ai.mjs` |

## Tests

- `scripts/smoke-api.sh`: auth, settings, connector listing and isolation, cross-origin block (33 checks).
- `scripts/smoke-connectors.sh` and `scripts/smoke-content.sh`: connect, test, disconnect, Tebar key rejection and encryption, the full idea to storyboard path, render, publish, and automation (voice over with the mock ElevenLabs TTS, which returns a real silent MP3 from `scripts/fixtures/`, render with voice, auto approval, auto publish, and a voice error stopping the chain). Run both with `bash scripts/smoke-mock.sh`, which starts `scripts/mock-ai.mjs`, adds mock keys to `.dev.vars`, and restores the file afterwards. Without server keys, `smoke-content.sh` checks that generation refuses with `AI_NOT_CONFIGURED`.

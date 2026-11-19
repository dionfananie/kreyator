# Kreyator: LLD D1 (Frontend and Backend)

| Field | Value |
|---|---|
| Version | D1 (draft) |
| Date | 2026-11-18 |
| Status | Draft for review |
| Scope | P0 frontend and backend design, traced to [PRD](PRD.md) and [use cases](USE-CASES.md) |

> **Interpretation:** “D1” is treated as Cloudflare D1. The backend design therefore uses Cloudflare Workers + D1. The frontend uses React + TypeScript + Tailwind CSS with shadcn/ui as the base component layer and Aceternity UI (registry `@aceternity`, via shadcn MCP) for visual and motion components (PRD §9.1). The meta-framework (Vite SPA vs Next.js) is still open.

## 1. Design goals

- Support the production path for the “bang oppia” Indonesian faceless explainer channel, while keeping channel rules configurable.
- Preserve the PRD’s human approval gates: verified facts before publishing, explicit final publish confirmation, and a manually selected TikTok privacy level.
- Make long-running AI, media, render, and publishing work resumable and visible.
- Keep provider-specific behavior behind adapters and keep media bytes out of D1.
- Keep FE and BE independently understandable; UI components do not own business rules or SQL access.

## 2. System boundaries

~~~mermaid
flowchart LR
  U[Creator] --> FE[Web client]
  FE -->|HTTPS /api/v1| W[Cloudflare Worker API]
  W --> D1[(Cloudflare D1<br/>relational metadata)]
  W --> OBJ[Object storage<br/>video, audio, image]
  W --> Q[Async job queue]
  Q --> AI[LLM / TTS / image / stock adapters]
  Q --> R[Render worker]
  Q --> P[Social publish adapters]
  AI --> OBJ
  R --> OBJ
  P --> S[YouTube / TikTok / Instagram / Facebook]
~~~

- **Selected for this draft:** Cloudflare Workers as the HTTP/API runtime and D1 as relational metadata storage.
- **Proposed boundary:** an object-storage adapter for media (Cloudflare R2 is the likely deployment choice) and an asynchronous queue/consumer for AI, render, and publish jobs. Confirm queue and storage products in HLD.
- **Not in the request path:** never keep an HTTP Worker request open while generating a full video or waiting for a platform upload. Create a durable job, return its ID, and update job state asynchronously.
- D1 stores IDs, metadata, facts, scripts, job state, and object references. It does not store video/image/audio blobs.

Cloudflare Workers expose incoming requests through a fetch handler and environment bindings; D1 is accessed from the Worker binding. D1 migrations are versioned SQL files. See [Workers handlers](https://developers.cloudflare.com/workers/runtime-apis/handlers/), [D1 Worker API](https://developers.cloudflare.com/d1/worker-api/), and [D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/).

## 3. Frontend design

### 3.1 Route and screen map

Authenticated shell:

- /dashboard: recent projects, next actions, connection/usage alerts.
- /channels/:channelId: channel rules, series, connected accounts.
- /channels/:channelId/projects: project list and status filters.
- /projects/new: start from an idea or a manually entered topic.
- /projects/:projectId/:step: single project workflow.
- /calendar: scheduled posts.
- /analytics: post metrics where platform APIs provide them.
- /settings/integrations: AI/voice/media providers and social account connections.
- /settings/usage: generation/render usage and limits.

Use the product designer’s five-step project shell as the navigation frame, expanded to cover all P0 requirements:

| Step | User task | PRD / use-case coverage |
|---|---|---|
| 1. Ideation | Generate, edit, select, and approve a topic | ID-1…ID-4, UC-03 |
| 2. Research and script | Verify facts; write VO; build/edit storyboard | RS-1…RS-4, SC-1…SC-3, UC-04…UC-06 |
| 3. Visuals and voice | Choose/upload visuals; generate and approve VO/assets | AS-1…AS-8, UC-07…UC-08 |
| 4. Edit and render | Preview scenes, adjust timing/subtitles, render and select cover | ED-1…ED-6, UC-09…UC-11 |
| 5. Publish | Prepare per-platform metadata, validate, confirm, schedule/publish | PB-3…PB-8, UC-12…UC-15 |

Analytics, idea library, channel settings, and account connections live outside the five-step editor. Review links and team review are P1.

### 3.2 Feature ownership

Keep route-level screens thin and put interaction and domain rules in feature-owned modules. Example layout (shadcn/Aceternity components land in a shared `components/ui/` folder; adapt routing after the meta-framework is selected):

    apps/web/src/
      app/                         # route registration and authenticated shell
      features/
        channels/                  # channel settings, brand rules
        ideas/                     # idea board and generation
        research/                  # claims, sources, verification
        scripts/                   # VO script and storyboard editing
        assets/                    # upload, generation, asset selection
        voiceover/                 # voice selection and previews
        editor/                    # scene preview and timing controls
        renders/                   # render history and status
        publishing/                # validation, platform metadata, schedule
        analytics/                 # platform metrics
        integrations/              # OAuth and provider connections
        usage/                     # limits and usage ledger
      shared/
        api/                       # typed HTTP client and error parsing
        auth/                      # session-aware route guards
        ui/                        # reusable primitives without product rules
        styles/                    # design tokens and global styles

Do not create empty files for every folder. A feature exposes only the smallest public interface its routes need. Shared components remain presentational; verification, readiness, cost, and publish rules belong to domain logic and must also be enforced by the backend.

### 3.3 Client state and interaction rules

| State | Owner | Rule |
|---|---|---|
| Unsaved text, open menus, current selection | Current feature/view | Keep local; warn before leaving if edits are dirty. |
| Projects, facts, jobs, assets, connections | Server | Treat API responses as source of truth; do not duplicate in a global store. |
| URL-shareable filters, sort, page | URL | Refresh/back navigation restores the view. |
| Step readiness and stale-artifact badges | Derived | Compute from persisted status/version relationships; do not maintain independent mutable copies. |

Interaction contract:

1. Each step has explicit loading, empty, ready, saving, failed, and stale states.
2. Editing text shows dirty/saving/saved status. Autosave may be used for text, but every save is acknowledged; step navigation flushes pending saves and cannot silently lose text.
3. Every async action returns a job ID. The page shows queued/progress/success/failure and offers retries only where the backend marks them safe.
4. Publish stays disabled until validation succeeds and required fields are complete. TikTok privacy has no preselected value. Final confirmation lists each account, caption, privacy/visibility, media, and schedule.
5. Changes to source facts, script/VO, scene order, visuals, voice, subtitles, or brand rules show exactly which downstream artifacts are stale.
6. Use semantic controls, visible keyboard focus, keyboard operation for scene ordering where possible, labeled errors, and announced job status.

### 3.4 API client behavior

- One typed client module owns URL construction, session handling, JSON parsing, request IDs, and normalized errors.
- Mutations include the current project revision. A conflict returns 409 REVISION_CONFLICT; the FE reloads the affected resource and offers a safe merge/retry path.
- Job polling uses bounded backoff; use server-sent events only if the chosen deployment supports them reliably. Polling remains the fallback.
- Never place OAuth tokens or provider API keys in browser storage, query strings, logs, or client analytics.

## 4. Backend design

### 4.1 Worker module boundaries

    apps/api/src/
      index.ts                      # thin fetch dispatcher and middleware composition
      routes/                       # HTTP parsing, validation, response mapping
      auth/                         # session verification and authorization
      features/
        channels/
        ideas/
        research/
        projects/
        scripts/
        assets/
        jobs/
        publishing/
        analytics/
        usage/
      domain/                       # state transitions, readiness, staleness, policies
      repositories/                 # D1 queries grouped by domain/table ownership
      providers/
        llm/
        tts/
        image/
        stock/
        social/
      storage/                      # object-storage adapter
      queue/                        # job producer, consumers, retry policy
      security/                     # token encryption, webhook signature checks
      shared/                       # input validators, errors, IDs, time
    migrations/                     # append-only D1 SQL migrations

- The Worker entrypoint handles request routing and shared middleware only.
- Route handlers validate inputs and call one feature service; feature services enforce domain rules and call repositories/adapters.
- Each repository owns its table queries. Use D1 prepared statements with bound values; never build SQL from user input.
- Keep provider DTOs inside adapters and map them into internal result types.
- Apply related D1 mutations through a transactional batch when they must succeed or fail together. D1 batch statements run sequentially and roll back as a sequence on failure; verify the exact operation semantics against the current API before relying on them.
- Add a new migration for each schema change. Never edit a migration after it has been applied.

### 4.2 API contract

Base path: /api/v1. JSON timestamps use ISO 8601 UTC. IDs are opaque strings. List endpoints use cursor pagination. Write endpoints validate at the boundary and return stable error codes.

Success response:

    { "data": {}, "requestId": "req_..." }

Error response:

    {
      "error": {
        "code": "FACT_UNVERIFIED",
        "message": "A numeric claim must be verified before rendering.",
        "fieldErrors": [],
        "retryable": false
      },
      "requestId": "req_..."
    }

Initial endpoint set:

| Method and path | Purpose | Result |
|---|---|---|
| GET /api/v1/me | Session user and workspace membership | User context |
| GET/POST /api/v1/workspaces/:workspaceId/channels | List/create channel | Channel |
| GET/POST /api/v1/channels/:channelId/projects | List/create project | Project |
| GET/PATCH /api/v1/projects/:projectId | Read/update project metadata | Project + revision |
| POST /api/v1/channels/:channelId/idea-generations | Request N ideas | 202 {jobId} |
| PATCH /api/v1/ideas/:ideaId | Edit/status-change an idea | Idea |
| POST /api/v1/projects/:projectId/research | Generate research suggestions | 202 {jobId} |
| GET/POST/PATCH /api/v1/projects/:projectId/facts | List/add/edit fact claims and verification state | Facts |
| GET/PUT /api/v1/projects/:projectId/script | Read/save script and scene structure | Script + revision |
| POST /api/v1/projects/:projectId/voiceover-generations | Generate one/all scene audio | 202 {jobId} |
| POST /api/v1/projects/:projectId/asset-uploads | Request upload authorization | Upload instructions |
| POST /api/v1/projects/:projectId/renders | Validate and enqueue render | 202 {jobId} |
| POST /api/v1/projects/:projectId/publish-validations | Validate target accounts and metadata | Validation result |
| POST /api/v1/projects/:projectId/publish-jobs | Confirm publish-now or scheduled publish | 202 {jobId} |
| GET /api/v1/jobs/:jobId | Read progress, attempts, safe error | Job |
| GET /api/v1/channels/:channelId/social-accounts | List connected account metadata | Accounts, no tokens |
| GET /api/v1/usage | Current usage and limits | Usage summary |

Use Idempotency-Key for create-job and publish requests. Require If-Match or expectedRevision for edits to versioned resources. Webhook endpoints are separately signed and idempotently processed. OAuth callbacks validate state and PKCE and never trust account IDs supplied by the browser.

### 4.3 D1 data model

All tables use TEXT opaque primary keys and UTC timestamps. Add workspace_id to workspace-owned records and enforce ownership in every query; a user-supplied ID is never sufficient authorization.

| Table | Key columns and constraints |
|---|---|
| users | id, email_normalized UNIQUE, display_name, created_at |
| workspaces | id, name, created_by, created_at |
| workspace_members | workspace_id, user_id, role; unique (workspace_id,user_id); P0 role is Owner |
| channels | id, workspace_id, name, language, timezone, brand_rules_json, version |
| ideas | id, workspace_id, channel_id, title, hook, angle, series_number, status, created_at |
| projects | id, workspace_id, channel_id, idea_id NULL, title, status, version, created_at, updated_at |
| facts | id, project_id, claim, value_text, unit, period, statement_type, formula_json NULL, source_url, source_date, verification_status, version |
| scripts | id, project_id UNIQUE, narration, language, version, updated_at |
| scenes | id, project_id, position, duration_ms, narration, on_screen_text, visual_description, version; unique (project_id,position) |
| assets | id, workspace_id, project_id, scene_id NULL, kind, storage_key, content_type, byte_size, sha256, source_url NULL, license_json, generation_metadata_json NULL, status |
| artifacts | id, project_id, kind, revision, source_versions_json, storage_key NULL, status, created_at; unique (project_id,kind,revision) |
| jobs | id, workspace_id, project_id, type, status, progress, attempt, idempotency_key, input_json, result_json NULL, error_code NULL, created_at, updated_at; unique (workspace_id,idempotency_key) |
| social_accounts | id, workspace_id, platform, external_account_id, display_name, token_ciphertext, token_expires_at, status; unique (platform,external_account_id) |
| posts | id, workspace_id, project_id, artifact_id, scheduled_at NULL, confirmed_by, created_at |
| post_targets | id, post_id, social_account_id, caption, metadata_json, privacy_level NULL, status, external_post_id NULL, error_code NULL; unique (post_id,social_account_id) |
| usage_ledger | id, workspace_id, job_id, meter, quantity, unit, created_at; unique (job_id,meter) |

Indexes: workspace/channel project lists by (workspace_id,channel_id,updated_at); ideas by (channel_id,status,created_at); facts/scenes/assets by (project_id,...); jobs by (workspace_id,status,created_at); scheduled targets by (status,scheduled_at). Add indexes for measured query paths and confirm query plans with realistic data.

Sensitive token values are never returned by repositories or APIs. Store only encrypted token ciphertext and expiry metadata; key management and rotation must be finalized in the security design before OAuth integration.

### 4.4 Status and artifact rules

Project lifecycle follows the use-case state machine: Idea → Approved → Researched → Storyboarded → Voiced → Animated → Rendered → Captioned → ReadyToPublish → Scheduled/Publishing → Published/PartiallyPublished. Rejected ideas are terminal for that idea. A failed target does not change a successful sibling target to failed.

Job states: queued → running → succeeded | failed | cancelled. Progress is monotonic within an attempt and bounded 0-100.

Artifact dependency rules (minimum):

- Fact/source change → stale script/storyboard, VO, subtitles, render, captions, and publish validation.
- Script or scene narration change → stale voiceover, subtitles, render, captions, and publish validation.
- Scene order/duration/visual/brand-rule change → stale preview/render and publish validation.
- Voiceover change → stale timings, subtitles, preview, render.
- Caption or platform metadata change → stale only that target’s validation.
- Successful publish snapshots the exact render revision and target metadata used.

A stale artifact cannot satisfy readiness. Render and publish readiness are calculated server-side from facts, CTA, safe-area checks, current asset revisions, media specs, per-platform required fields, and usage limits.

### 4.5 Async processing and duplicate prevention

1. API validates request, workspace membership, resource revision, and usage limit.
2. In a D1 batch, create the job and any reservation/ledger row required for the action.
3. Enqueue the job with its durable ID; if enqueue fails, leave a recoverable outbox state for a scheduled dispatcher.
4. Consumer claims the job, increments attempt, executes the provider adapter, and records output/object references.
5. On success, update artifact/project readiness and job status. On expected failure, store a sanitized code and retryability.
6. Publishing creates one target task per social account. Retry only failed accounts and use a stable idempotency key. Platform idempotency guarantees vary, so reconcile status before a retry where duplicate risk exists.

Queue, object-storage choice, and outbox implementation remain HLD decisions; the state and idempotency contract above is required regardless of product choice.

## 5. Security and privacy rules

- Verify session and workspace ownership on every read/write endpoint.
- Keep social OAuth tokens and AI provider keys server-side; encrypt user-specific credentials and never log them.
- OAuth connect uses state + PKCE, validates scopes, and stores only the selected account connection. Revocation/deletion removes credentials and flags related scheduled jobs for review.
- Limit upload type, size, and duration; validate content after upload; use unguessable object keys and short-lived upload authorization.
- Webhooks verify provider signatures and deduplicate event IDs.
- Publish requires a current render, passing validation, explicit final user confirmation, and valid per-platform metadata. TikTok privacy is required every time.
- Sanitize errors and logs; do not log full scripts, private media URLs, or raw provider payloads by default.

## 6. Design-level acceptance criteria

- A user cannot read or mutate another workspace’s resource by changing an ID in a request.
- Updating a fact or script revision marks all dependent artifacts stale; old outputs cannot pass render/publish readiness.
- Two publish requests with the same idempotency key create one logical publish action.
- Retrying one failed platform target never re-submits a target already confirmed live.
- An unverified numeric claim, missing mandatory CTA, expired account connection, or missing TikTok privacy selection blocks the operation with a field-level explanation.
- A Worker restart does not lose queued work or make the UI report false success.
- The UI remains usable while generation/render/publish jobs run and shows recovery actions.
- Schema changes use new numbered SQL migrations and apply to a clean local D1 database.

## 7. Decisions still open

| Decision | Draft recommendation | Needed before |
|---|---|---|
| Frontend meta-framework | UI stack is decided (React + TS + Tailwind, shadcn/ui + Aceternity). Choose Vite SPA or Next.js based on hosting (Cloudflare Pages/Workers) and SSR needs. | Frontend implementation |
| D1 ORM or direct SQL | Start with direct prepared statements behind repositories; add a typed query layer only if it improves safety without hiding SQL behavior. | First migration |
| Object storage and queue | Cloudflare R2 + Queues are candidates; confirm cost, media limits, and retry needs. | Asset/render implementation |
| Auth provider and session model | Select one provider; use HttpOnly, Secure, SameSite cookies with server-side session validation. | Auth implementation |
| BYOK vs product-managed AI credentials | PRD and designer brief differ; resolve who supplies provider keys, supported providers, and usage billing. | AI integration |
| Direct social OAuth vs Tebar adapter | PRD lists direct platform OAuth; current manual workflow uses Tebar. Confirm MVP route and platform audit dependency. | Publish implementation |
| Review/approval scope | P0 owner self-approval; multi-user review remains P1 unless scope changes. | Workspace screens |

## 8. Implementation sequence

1. Resolve decisions affecting scaffolding, credentials, and social publishing.
2. Create Worker/API skeleton, D1 binding, numbered migrations, local fixtures, and workspace authorization boundary.
3. Build FE shell and project route with typed API client and explicit loading/error/empty states.
4. Implement the D1-backed ideation → facts → script/storyboard path before asset/render work.
5. Add object storage and one async job vertical slice, then voice/assets/render.
6. Implement publish validation and one platform adapter before multi-platform scheduling.
7. Add analytics and P1 collaboration after publish status is reliable.

## References

- [Cloudflare Workers handlers](https://developers.cloudflare.com/workers/runtime-apis/handlers/)
- [Cloudflare D1 Worker API](https://developers.cloudflare.com/d1/worker-api/)
- [Cloudflare D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/)
- [Aceternity UI CLI and MCP setup](https://ui.aceternity.com/docs/cli)

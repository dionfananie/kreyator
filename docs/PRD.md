# PRD: Idea-to-Publish Video Studio (working name: "Kreyator")

| Field | Value |
|---|---|
| Version | 0.5 (draft) |
| Date | 2026-11-18 |
| Owner | Product / Engineering |
| Status | Draft; open questions in §13 |
| Related | [USE-CASES.md](USE-CASES.md); use cases based on the current "bang oppia" production pipeline |

**Changes in 0.5:** selected the UI stack (§9.1): React + TypeScript + Tailwind CSS, shadcn/ui as the base component layer, and Aceternity UI (registry `@aceternity`, via shadcn MCP) for visual and motion components.

**Changes in 0.4:** expanded §8 into measurable, prioritized non-functional requirements for the MVP.

**Changes in 0.3:** removed the UI library decision; the interface remains framework- and component-library-neutral pending a later choice.

**Changes in 0.2:** added research & fact-check, brand-rule and pipeline requirements (§6.10) from the real production pipeline; first launch use case is an Indonesian faceless explainer channel.

---

## 1. Summary

A web app that takes a creator or marketing team from **an idea to a published short-form video** in one place:

**Ideate → Script → Generate assets → Edit & render video → Review → Schedule & publish → Measure.**

Today this work is spread over 5-8 tools (notes, ChatGPT, stock sites, TTS, CapCut/Premiere, a scheduler, and each platform's native app). The product removes the hand-offs, keeps everything in one project, and uses AI where it saves the most time (ideas, scripts, voiceover, captions, B-roll), while the user keeps control of every step.

## 2. Problem

- Short-form video is the main growth channel, but making it consistently takes hours per video.
- Context is lost between tools: the idea lives in one app, the script in another, the files in a drive, the schedule in a third app.
- Every platform has different specs (aspect ratio, length, caption limits, hashtags), so one video becomes several manual exports and uploads.
- Small teams have no simple review/approval loop before something goes public.

## 3. Goals and non-goals

### Goals
1. Produce a publish-ready vertical video (9:16, 15-90 s) from a one-line idea with as few manual steps as possible.
2. Publish or schedule the same video to several platforms in one action, with per-platform captions.
3. Keep the human in control: every AI output is editable, and nothing is published without an explicit user action or an approved schedule.
4. Show basic performance per post so the next ideas can be better.

### Non-goals (v1)
- A full professional NLE (multi-track timeline like Premiere/DaVinci).
- Long-form video (> 10 min) and live streaming.
- Paid ad campaign management.
- Native mobile apps (responsive web only; mobile app is a later phase).
- Community inbox / comment replies (phase 3).

## 4. Target users (personas)

| Persona | Need | Key pain |
|---|---|---|
| **Solo creator** | 3-7 videos/week on TikTok, Reels, Shorts | Time; staying consistent |
| **SMB marketer** | Product/promo videos for a brand | No video skills; brand consistency |
| **Agency / social team** | Many brands, many accounts | Approvals, multiple workspaces, scheduling at scale |

Primary persona for MVP: **Solo creator + SMB marketer**.

## 5. User journey (end to end)

```mermaid
flowchart LR
  A[Idea board] --> B[Script & storyboard]
  B --> C[Asset generation<br/>voice, B-roll, images, music]
  C --> D[Editor & render]
  D --> E[Review / approve]
  E --> F[Captions per platform]
  F --> G[Schedule / publish]
  G --> H[Analytics]
  H --> A
```

## 6. Functional requirements

Priority: **P0** = MVP, **P1** = shortly after MVP, **P2** = later.

### 6.1 Workspace, accounts, projects
| ID | Requirement | Priority |
|---|---|---|
| WS-1 | Sign up / sign in (email + Google OAuth) | P0 |
| WS-2 | Workspace with members and roles: Owner, Editor, Reviewer | P1 (Owner only in P0) |
| WS-3 | Brand kit: logo, colors, fonts, intro/outro, default voice, tone of voice | P0 |
| WS-4 | Project = one video, holding idea, script, assets, renders, posts, history | P0 |
| WS-5 | Multiple workspaces per user (agencies) | P2 |

### 6.2 Ideation
| ID | Requirement | Priority |
|---|---|---|
| ID-1 | Generate N video ideas from a topic, niche, product URL, or brand kit | P0 |
| ID-2 | Each idea has: hook, angle, target platform, format (talking head, faceless, listicle, tutorial, product demo) | P0 |
| ID-3 | Idea board (Kanban: Backlog → In production → Scheduled → Published) | P0 |
| ID-4 | Save, edit, tag, and vote on ideas | P0 |
| ID-5 | Trend input: paste trending topics/links or pull from a trends source | P1 |
| ID-6 | "More like this" from best-performing past posts (uses analytics) | P2 |

### 6.3 Script & storyboard
| ID | Requirement | Priority |
|---|---|---|
| SC-1 | Generate a script from an idea with target length (15/30/60/90 s) and tone | P0 |
| SC-2 | Script is split into **scenes**; each scene has narration text, on-screen text, visual description, duration | P0 |
| SC-3 | Inline edit, regenerate one scene, rewrite (shorter, punchier, more formal) | P0 |
| SC-4 | Hook variants (generate 3 alternative first lines) | P1 |
| SC-5 | Multi-language script and translation | P1 |

### 6.4 Asset generation & library
| ID | Requirement | Priority |
|---|---|---|
| AS-1 | AI voiceover (TTS) per scene, choose voice, speed; regenerate per scene | P0 |
| AS-2 | Upload own media (video, image, audio) | P0 |
| AS-3 | Visuals per scene: stock footage search **or** AI image generation; AI video clips optional | P0 stock+image, P1 AI video |
| AS-4 | Background music from a licensed library, auto-ducked under voice | P0 |
| AS-5 | Auto-generated subtitles (word-level timing) from voiceover or uploaded audio | P0 |
| AS-6 | Asset library per workspace with search and reuse | P1 |
| AS-7 | AI avatar / talking head | P2 |
| AS-8 | Store license/source info for every stock or generated asset | P0 |

### 6.5 Editor & render
| ID | Requirement | Priority |
|---|---|---|
| ED-1 | Scene-based editor (not a full timeline): reorder scenes, swap visual, trim, change duration | P0 |
| ED-2 | Caption styles (templates), position, highlight current word | P0 |
| ED-3 | Apply brand kit (logo watermark, fonts, colors, intro/outro) | P0 |
| ED-4 | Real-time browser preview | P0 |
| ED-5 | Server-side render to MP4 (H.264/AAC), 1080×1920; also 1:1 and 16:9 | P0 9:16, P1 others |
| ED-6 | Render progress and notification when done | P0 |
| ED-7 | Version history of renders; restore earlier version | P1 |
| ED-8 | Simple multi-track timeline (advanced mode) | P2 |

### 6.6 Review & approval
| ID | Requirement | Priority |
|---|---|---|
| RV-1 | Share a review link; reviewer can approve or request changes | P1 |
| RV-2 | Time-stamped comments on the video | P1 |
| RV-3 | Workspace setting: "require approval before publish" | P1 |

### 6.7 Publishing & scheduling
| ID | Requirement | Priority |
|---|---|---|
| PB-1 | Connect social accounts by OAuth: **TikTok, Instagram (Reels), YouTube (Shorts), Facebook Page** | P0 |
| PB-2 | LinkedIn, X, Threads, Pinterest | P1/P2 |
| PB-3 | One publish dialog: pick accounts, per-platform caption/title/hashtags, cover image, privacy settings | P0 |
| PB-4 | AI-generated captions & hashtags per platform, respecting each platform's limits | P0 |
| PB-5 | Publish now or schedule (user timezone); calendar view | P0 |
| PB-6 | Pre-publish validation: length, aspect ratio, file size, caption length, required fields (e.g. YouTube "made for kids") | P0 |
| PB-7 | Publish status per platform (queued, processing, live, failed) with retry and clear error messages | P0 |
| PB-8 | Token refresh; warn user when a connection expires | P0 |
| PB-9 | Suggested best posting times | P2 |

### 6.8 Analytics
| ID | Requirement | Priority |
|---|---|---|
| AN-1 | Per post: views, likes, comments, shares (where the platform API provides them) | P1 |
| AN-2 | Dashboard per account and per period | P1 |
| AN-3 | Feed best performers back into ideation (ID-6) | P2 |

### 6.9 Billing
| ID | Requirement | Priority |
|---|---|---|
| BL-1 | Plans with monthly credits (AI generation + render minutes) | P1 (P0: free beta with hard limits) |
| BL-2 | Usage meter visible to the user; block before overspending | P0 |

### 6.10 Research, brand rules & pipeline (added in 0.2)
Source: the manual pipeline already used for the "bang oppia" channel. Details in [USE-CASES.md](USE-CASES.md).

| ID | Requirement | Priority |
|---|---|---|
| RS-1 | Fact list per project: claim, value, unit, period, source URL, release date, Verified flag | P0 |
| RS-2 | Tag each statement Fact / Simulation / Opinion; simulations store their formula and are recalculated | P0 |
| RS-3 | Block render/publish when an on-screen number has no verified fact | P0 |
| RS-4 | Auto "verification notes before publish" per project | P1 |
| BR-1 | Mandatory end CTA per channel, checked in storyboard and caption | P0 |
| BR-2 | Safe-area and subtitle-zone checks per scene | P0 |
| BR-3 | Pronunciation dictionary per channel (numbers, brand names) | P1 |
| PL-1 | Stale-artifact tracking: an upstream edit marks downstream outputs stale | P0 |
| PL-2 | Per-platform default publish options per channel; TikTok privacy never defaulted | P0 |
| PL-3 | Scene timings re-synced to the final voiceover before animation | P0 |
| PL-4 | Series numbering per channel (#16, #17, …) and duplicate-topic check | P1 |

## 7. Platform publishing constraints (must design for)

These affect scope and launch timing; verify current rules before build, as platforms change them.

| Platform | Key constraint |
|---|---|
| **TikTok** (Content Posting API) | App must pass TikTok's audit; until then, posts from the app are limited to private visibility. Requires user's creator info check before posting. |
| **Instagram** (Graph API, Reels) | Only Business/Creator accounts linked to a Facebook Page; needs Meta app review for publishing permissions; video must be on a public URL for Meta to fetch. Daily publishing limit per account. |
| **YouTube** (Data API v3) | Upload costs a large share of the default daily quota (quota increase needed at scale); unverified API projects upload as private until the project passes Google's audit; "made for kids" must be set. |
| **Facebook Page** | Meta app review; Page-level permissions. |
| **X** | Paid API tiers; media upload limits. |

**Implication:** start platform app reviews/audits in **week 1**; they are on the critical path to a public launch.

## 8. Non-functional requirements

These requirements define quality and operational targets for the MVP. P0 targets are acceptance criteria for the private beta; P1 items can follow after the MVP. Performance and availability targets exclude failures or maintenance of external AI and social-platform services, but the product must show those failures clearly and preserve user work.

| ID | Area | Requirement / acceptance target | Priority |
|---|---|---|---|
| NFR-1 | Responsiveness | On a supported desktop browser and a typical broadband connection, the main project view becomes usable within 3 s at P75; normal navigation and editor interactions respond within 200 ms at P95. Long-running generation, upload, render, and publish actions show progress within 2 s and never block other project navigation. | P0 |
| NFR-2 | Generation and rendering | Idea/script generation streams or returns a useful result within 10 s at P95 when the provider is healthy. A 60 s, 1080×1920 video render completes within 3 min at P95 on the defined MVP render profile. Uploads, generation, rendering, and publishing run asynchronously and expose a durable status. | P0 |
| NFR-3 | Service availability | The application API and project workspace target 99.5% monthly availability during private beta, excluding planned maintenance and external provider/platform outages. External outages must degrade only affected actions; users can still view and edit saved project data. | P0 |
| NFR-4 | Job reliability | AI, render, and publish jobs persist across worker restarts. Transient failures retry with bounded exponential backoff and a visible final status. Publish requests use an idempotency key per project version and target account; retrying a failed target must not duplicate a successful post. The UI must distinguish queued, processing, succeeded, partially succeeded, and failed states. | P0 |
| NFR-5 | Data durability and recovery | Persisted project data and completed assets are backed up at least daily. MVP recovery targets: RPO <= 24 hours and RTO <= 8 hours. A restore procedure is documented and demonstrated before public launch. | P0 |
| NFR-6 | Security | All network traffic uses TLS 1.2 or later. OAuth refresh/access tokens and provider credentials are encrypted at rest using managed encryption keys; secrets never appear in application logs, analytics events, or client error messages. Enforce authorization on every workspace resource and use least-privilege OAuth scopes. | P0 |
| NFR-7 | Tenant isolation and access | A user can access only workspaces where they are a member. P0 has an Owner role; role enforcement is server-side. Authorization tests must cover cross-workspace reads and writes before beta. Shared review links (P1) must be revocable and scoped to the reviewed project. | P0; review-link detail P1 |
| NFR-8 | Privacy and lifecycle | Collect only data needed for the requested workflow. Provide user-initiated export and account/workspace deletion. Deletion removes active project data and media within 30 days; backup copies expire through the documented backup cycle. Show which external AI and social providers receive content before first use and do not send social tokens to AI providers. | P0 |
| NFR-9 | Content safety and provenance | Preserve source URLs, dates, asset licenses, fact/simulation/opinion labels, and AI-generated-content metadata through export and publishing. Never remove a verification block or required platform disclosure silently. Moderation or provider failures must be visible and must not be represented as successful checks. | P0 |
| NFR-10 | Accessibility | Meet WCAG 2.1 AA for core web workflows: keyboard access, visible focus, labeled controls, sufficient contrast, semantic headings, and screen-reader announcements for validation and job status. Video output supports captions and keeps text within the configured safe areas. | P0 |
| NFR-11 | Compatibility and responsive layout | Support the latest two stable major versions of Chrome, Edge, Safari, and Firefox. Core create/edit/review/publish flows work at 768 px viewport width and above; narrower layouts remain readable and usable for status checks and basic edits. | P0 |
| NFR-12 | Localization and time | MVP UI, generated-content controls, and validation support Indonesian and Asia/Jakarta by default. Store timestamps in UTC and display/schedule them in the user's selected timezone; daylight-saving and timezone changes must not shift a confirmed scheduled post unexpectedly. | P0 |
| NFR-13 | Observability and support | Each async job has a correlation ID, timestamps, attempt count, provider/platform, and sanitized failure reason. Operators can trace an idea-to-publish job across services without exposing tokens or full private content. User-facing errors include a safe explanation and a next action where possible. | P0 |
| NFR-14 | Maintainability and integration boundaries | AI, TTS, media generation, storage, and social publishing integrations are isolated behind replaceable provider adapters. Provider-specific errors and capabilities are normalized for the product UI. Document API contracts, job state transitions, and operational recovery steps before public launch. | P1 |
| NFR-15 | Capacity and cost control | Before public launch, benchmark the expected pilot workload and document the supported concurrent users, upload limits, queue latency, and render capacity. Enforce configurable per-user/workspace usage limits and stop before unapproved paid usage; show estimated or actual usage for each generation/render job. | P0 |

## 9. High-level architecture (for HLD)

```mermaid
flowchart TB
  UI[Web app<br/>Next.js / React] --> API[API layer<br/>REST/tRPC + Auth]
  API --> DB[(Postgres)]
  API --> OBJ[(Object storage<br/>S3/R2 + CDN)]
  API --> Q[Job queue<br/>Redis/BullMQ or SQS]
  Q --> AIW[AI workers<br/>LLM, TTS, image/video gen, STT]
  Q --> RW[Render workers<br/>Remotion / FFmpeg]
  Q --> PW[Publish workers<br/>platform adapters]
  Q --> SW[Scheduler]
  PW --> SOC[TikTok / IG / YT / FB APIs]
  AIW --> EXT[AI providers]
  RW --> OBJ
  SOC -->|webhooks / polling| AN[Analytics sync]
  AN --> DB
```

Key design choices to confirm in HLD:
- **Video composition as data** (JSON scene graph) → same source renders the browser preview and the server MP4 (e.g. Remotion), so preview = output.
- **Provider abstraction** for LLM, TTS, image, video, stock, so vendors can be swapped on cost/quality.
- **Platform adapter interface** (`validate`, `upload`, `publish`, `status`, `metrics`) per social network.
- **Async everything**: AI generation, render, and publish are jobs with status, retries, and webhooks to the UI (SSE/WebSocket).

### 9.1 UI & design system (decided)
- **Stack:** React + TypeScript + Tailwind CSS. Aceternity components are React + Tailwind and are installed through the shadcn CLI, so this is the frontend base.
- **Components:** shadcn/ui for core app controls (forms, dialogs, tables, menus, toasts); Aceternity UI (registry `@aceternity` in `components.json`, searchable through the shadcn MCP) for visual and motion elements such as empty states, onboarding, preview cards and highlights. Components are copied into the repo, not imported as a runtime dependency, so they can be edited.
- **Use motion sparingly:** editor, storyboard and publish screens stay fast and calm; heavy effects only on low-frequency screens. Respect `prefers-reduced-motion`.
- Define reusable visual tokens (color, type, spacing, radius, shadow) as Tailwind theme / CSS variables, starting from the Product Designer prototype tokens, and keep accessible behavior (labels, keyboard interaction, focus, status announcements) for every component, including Aceternity ones.
- Meta-framework (e.g. Vite SPA vs Next.js) and hosting are chosen in HLD; they do not change the component choice.

Core entities (for LLD): `User, Workspace, Member, BrandKit, Idea, Project, Script, Scene, Asset, Render, SocialAccount, Post, PostTarget, Schedule, Job, MetricSnapshot, CreditLedger`.

## 10. Success metrics

Targets below are proposed starting points, to be set with real baseline data.

| Metric | Proposed MVP target |
|---|---|
| Time from idea to rendered video (median) | < 15 min |
| Activation: new user publishes ≥ 1 video in first 7 days | ≥ 30% |
| Weekly published videos per active user | ≥ 3 |
| Publish success rate (first attempt) | ≥ 97% |
| Render success rate | ≥ 99% |
| AI cost per rendered video | within plan margin (set after provider pricing) |

## 11. Release plan

| Phase | Scope | Indicative duration* |
|---|---|---|
| **0. Foundations** | Auth, workspace, projects, storage, job queue; **submit TikTok/Meta/Google app reviews** | 2-3 weeks |
| **1. MVP (private beta)** | Ideation, script/scenes, TTS, stock + AI images, music, subtitles, scene editor, 9:16 render, publish/schedule to TikTok, IG Reels, YT Shorts, FB; usage limits | 8-10 weeks |
| **2. Teams & insight** | Review/approval, roles, analytics, other aspect ratios, asset library, billing, multi-language | 6-8 weeks |
| **3. Scale** | AI video clips, avatars, LinkedIn/X/Threads/Pinterest, agency workspaces, best-time suggestions, comment inbox, mobile app | ongoing |

*Assumes a small team (2-3 full-stack engineers + 1 designer). Platform review time is outside the team's control.

## 12. Risks & mitigations

| Risk | Mitigation |
|---|---|
| Platform app reviews delay public publishing | Start in phase 0; beta users can publish as private/draft or download MP4 and post manually |
| AI generation cost too high per video | Provider abstraction, caching, per-scene regeneration, credit limits |
| Render time / infra cost | Queue + autoscaling workers; render at 1080p max in MVP |
| Copyright of music/stock/AI assets | Licensed libraries only, store license per asset, block unlicensed music in publish |
| Platform API changes | Adapter pattern, contract tests, monitoring of publish errors |
| Harmful or policy-violating content | Moderation before publish; user owns final approval |
| Token expiry causes missed scheduled posts | Refresh ahead of time; notify user 24 h before a scheduled post if a connection is broken |

## 13. Open questions (need decisions)

1. **Target market & language:** global English first, or Indonesian + English? (The first real use case, "bang oppia", is Indonesian, so the MVP UI may stay English while content is Indonesian.)
2. **Business model:** subscription with credits, pay-per-video, or internal tool (no billing)?
3. **Primary user:** solo creators or brands/agencies first? (changes priority of approvals & multi-workspace)
4. **AI video:** must MVP include text-to-video clips, or are stock + AI images enough?
5. **Preferred providers / budget** for LLM, TTS, image/video generation, stock media.
6. **Stack preference / constraints:** cloud (AWS/GCP/Vercel), existing team skills.
7. **Launch platforms:** confirm TikTok, Instagram, YouTube, Facebook for MVP.
8. **Compliance:** any regions or industries with extra rules (e.g. kids' content, finance, health)?

## 14. Next documents

1. **HLD**: architecture, services, data flow, infra, vendor choices, cost model.
2. **LLD**: DB schema, API contracts, job state machines, platform adapter specs, scene-graph JSON schema.
3. **UX flows & wireframes** for the 6 core screens: Idea board, Script editor, Scene editor, Publish dialog, Calendar, Analytics.

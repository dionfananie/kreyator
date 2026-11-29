# Kreyator: Phase 1 Plan (Cloudflare, D1, auth, Settings, local runner)

> **Superseded on 2026-11-19.** The local runner, the vendor CLIs, and the SDK-in-runner design described below were removed. Connectors now run on the server with product keys (Tebar: the user's own key, encrypted). Read this file as history; the current design is in `README.md` ("Connectors") and `plan.md`.

| Field | Value |
|---|---|
| Parent | `plan.md` §5 Phase 1 |
| Date | 2026-11-19 |
| Status | Built and verified locally; Google sign-in waits for the OAuth client; production deploy waits for approval |
| Decisions | Local runner for AI and service connectors (user's own logins and keys, never on our server). Better Auth with Google sign-in, sessions in D1. npm is the package manager. |

## 1. Goal

Turn Settings from a simulation into real, saved state, and give every connector a real connection path:

- Cloudflare: a D1 database bound to the Worker, numbered migrations applied locally and remotely.
- Auth: Google sign-in (Better Auth), HttpOnly session cookie, every app route behind a session.
- Settings saved to D1: AI models, connectors, project defaults, profile and account.
- Connectors through the **Kreyator runner**, a small Node program on the user's own computer. Every connector uses a key the runner stores locally (`npm run runner -- connect <provider>`). Vendor CLI logins were dropped on 2026-11-19.
  - Claude: the Claude Agent SDK (`@anthropic-ai/claude-agent-sdk`), which ships its own binary, so no global `claude` install. Needs an Anthropic API key.
  - ChatGPT: the OpenAI Agents SDK (`@openai/agents`). It takes an OpenAI API key only, not a ChatGPT subscription login. Tracing is switched off.
  - Gemini: Google AI Studio key over REST.
  - DeepSeek, GLM, ElevenLabs, Tebar: key over REST.
- Unchanged ("coming soon" stays as is): Notifications tab and direct posting per platform.

## 2. Why a local runner

Facts checked on 2026-11-19 that rule out "everything inside the Worker":

- A Cloudflare Worker cannot spawn a process, and the Claude Agent SDK runs a local binary, so it needs Node on a real machine.
- Anthropic does not allow third-party apps to offer Claude.ai subscription login to their users ([Agent SDK docs](https://code.claude.com/docs/en/agent-sdk/overview)), so Kreyator uses an API key, not a login.
- Z.ai limits the GLM Coding Plan to its supported tools, so GLM uses a regular Z.ai API key.
- Tebar offers a REST API with Bearer API keys and an MCP server, no OAuth for third-party apps and no CLI ([docs](https://docs.tebar.app/api)).
- DeepSeek has no official CLI.

So the Worker holds state and a job queue; the runner holds credentials and does the work. Credentials never leave the user's computer. The same runner hosts the render module in Phase 5.

**Scope limit:** this model is for the owner's own use. Opening Kreyator to other users needs the server-side API model (`plan.md`, Phase 4) because subscription logins cannot be shared.

## 3. Architecture

```mermaid
flowchart LR
  B[Browser: Settings] -- cookie session --> W[Worker: RR7 + /api/v1]
  W --> D[(D1)]
  R[Kreyator runner on your computer] -- Bearer runner token, poll every 3s --> W
  R --> C1[Claude Agent SDK, OpenAI Agents SDK]
  R --> C2[Gemini, DeepSeek, Z.ai, ElevenLabs, Tebar REST with local keys]
```

- **Pairing:** Settings creates a one-time code (10 minutes). `npm run runner -- pair <code> --url <app url>` exchanges it for a runner token. D1 keeps only the SHA-256 hash of the token.
- **Heartbeat:** the runner calls `POST /api/v1/runner/heartbeat` every 3 s with its version and, every 60 s or after a job, the status of each connector. The reply carries the queued jobs for that user, claimed atomically.
- **Jobs:** `connector.test` and `connector.disconnect`, created by Settings (`202 {jobId}`), finished by `POST /api/v1/runner/jobs/:id/result`. The UI polls the job. Runner offline means the job waits and the UI says so.
- **Statuses:** `connected`, `not_installed`, `signed_out`, `error`, reported by the runner per provider. "Connected" in the UI means the runner reports it ready, not a flag the browser sets.

## 4. Data model (D1)

`migrations/0001_auth.sql`: Better Auth tables (`user`, `session`, `account`, `verification`), generated from the Better Auth schema, not hand-written.

`migrations/0002_app.sql`:

| Table | Purpose | Key fields |
|---|---|---|
| `workspaces` | one personal workspace per user, created on first sign-in | `id`, `name`, `owner_user_id` |
| `workspace_members` | authorization boundary | `workspace_id`, `user_id`, `role` |
| `channels` | skeleton for later phases | `workspace_id`, `name` |
| `projects` | skeleton for later phases | `workspace_id`, `title`, `status`, `revision` |
| `user_settings` | everything in Settings | `timezone`, `lang`, `llm_prefs` JSON, `project_defaults` JSON, `revision` |
| `runner_pairings` | one-time codes | `code_hash`, `user_id`, `expires_at`, `used_at` |
| `runners` | paired computers | `user_id`, `name`, `platform`, `token_hash`, `last_seen_at`, `revoked_at` |
| `connector_status` | last state per provider | `user_id`, `provider`, `state`, `method`, `detail`, `checked_at` |
| `runner_jobs` | work for the runner | `kind`, `payload`, `state`, `result`, `error_code`, `attempts` |

Rules: every query is scoped by the session user (or the runner's owner); settings edits use `expectedRevision` and return `409 REVISION_CONFLICT` on a stale write; errors use `{ error: { code, message, fieldErrors?, retryable }, requestId }`.

## 5. API

| Method and path | Caller | Result |
|---|---|---|
| `GET/POST /api/auth/*` | browser | Better Auth (Google sign-in, session, sign out, delete user) |
| `GET /api/v1/me` | session | user, workspace |
| `GET /api/v1/settings` | session | settings + revision |
| `PATCH /api/v1/settings` | session | partial update with `expectedRevision` |
| `GET /api/v1/connectors` | session | runners (online if seen in the last 15 s) and per-provider status |
| `POST /api/v1/runner/pairings` | session | `{ code, expiresAt }` |
| `DELETE /api/v1/runners/:id` | session | revoke a runner |
| `POST /api/v1/connectors/:provider/test` | session | `202 { jobId }` |
| `POST /api/v1/connectors/:provider/disconnect` | session | `202 { jobId }` |
| `GET /api/v1/jobs/:id` | session | job state and result |
| `POST /api/v1/runner/pair` | code | `{ runnerId, token }` |
| `POST /api/v1/runner/heartbeat` | runner token | `{ jobs }` |
| `POST /api/v1/runner/jobs/:id/result` | runner token | ack |

## 6. Runner CLI (`runner/`)

Plain Node ESM, no build step, run with `npm run runner -- <command>`. Config and keys in `~/.config/kreyator-runner/` with file mode 0600.

| Command | What it does |
|---|---|
| `pair <code> --url <app>` | pairs this computer |
| `connect <provider>` | Asks for the key with hidden input, verifies it with one real call, saves it locally only if the call works |
| `disconnect <provider>` | Kreyator stops using the provider and the runner deletes its key |
| `status` | table of every connector |
| `start` | heartbeat loop, runs jobs |

Checks per provider:

| Provider | Method | Ready when | Test |
|---|---|---|---|
| Claude | Agent SDK, local key | key stored | `query()` one-word reply, all tools off |
| ChatGPT | Agents SDK, local key | key stored | `run()` one-word reply |
| Gemini | local key | key stored | `GET generativelanguage.googleapis.com/v1beta/models` |
| DeepSeek | local key | key stored | `GET api.deepseek.com/models` |
| GLM | local key (Z.ai) | key stored | minimal chat completion |
| ElevenLabs | local key | key stored | `GET api.elevenlabs.io/v1/user` |
| Tebar | local key | key stored | `GET api.tebar.app/v1/me` |

Provider errors map to actions: 401 becomes "Kunci ditolak, jalankan connect lagi", 429 becomes "batas pemakaian tercapai", timeout becomes "Coba lagi".

## 7. Settings UI changes

- New `/login` page (Google). The studio layout loader redirects to it without a session.
- **Model AI:** cards show the real runner status. "Hubungkan" opens a dialog with the exact command and waits live until the runner reports the connector ready. "Uji koneksi" runs a real job. "Putuskan" runs a disconnect job. Default LLM, per-step LLM, and model choice are saved to D1.
- **Connector:** a new "Runner" card (pair, online/offline, last seen, revoke). ElevenLabs and Tebar use the same dialog flow. Direct posting stays "Coming soon".
- **Default proyek:** saved to D1, still applied to new projects.
- **Notifikasi:** unchanged, "Coming soon".
- **Profil & akun:** name and photo from Google; name editable; email read-only (owned by Google); language and timezone saved; "Keluar dari semua perangkat" revokes all sessions; "Hapus akun" deletes the user and their data after confirmation.
- **Penggunaan:** unchanged sample meters (real metering is Phase 4).
- Every save has loading, saving, saved, and failed states; a stale revision shows a reload prompt.

## 8. Cloudflare setup

1. `wrangler d1 create kreyator-db`, binding `DB` in `wrangler.json`.
2. `wrangler d1 migrations apply kreyator-db --local` and `--remote`.
3. Secrets (`wrangler secret put` for production, `.dev.vars` locally): `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`. `BETTER_AUTH_URL` as a var per environment.
4. Google OAuth client (made by the owner in Google Cloud Console) with redirect URIs `http://localhost:4173/api/auth/callback/google` and the production `https://<worker host>/api/auth/callback/google`.
5. Deploy only after the owner confirms.

## 9. Checklist

- [x] D1 `kreyator-db` created (APAC), bound as `DB`, migrations 0001 and 0002 applied locally and remotely
- [x] Better Auth wired (`api/auth/*`), `/login`, session guard on the studio layout, workspace created on first sign-in
- [x] Repositories with user scoping; `/api/v1/me`, settings, connectors, pairings, jobs, runner endpoints
- [x] Runner CLI: pair, connect, disconnect, status, start; vendor CLIs installed (`claude` 2.1.328, `gemini` 0.69.0; `codex` 0.154.0 already present)
- [x] Settings wired to the API (all tabs above), demo hook removed
- [x] Verification: `tsc -b` clean, `rsbuild build` OK, `wrangler deploy --dry-run` OK (764 KiB gzip); `scripts/smoke-api.sh` 43/43 (two users, no cross-user access, revision conflict, cross-origin block, runner pairing and revoke, job round trip, cascade delete); ChatGPT tested for real through `codex exec`; disconnect and reconnect from the CLI updates the open dialog; a rejected DeepSeek key is not stored
- [ ] Claude and Gemini: owner signs in once with `npm run runner -- connect claude` / `gemini` (interactive login)
- [ ] DeepSeek, GLM, ElevenLabs, Tebar: owner runs `npm run runner -- connect <id>` with their own key
- [ ] Google sign-in tested once the owner supplies the OAuth client
- [ ] Production: `wrangler secret put` for the auth secrets, `BETTER_AUTH_URL`, deploy (after approval)
- [x] `plan.md` and README updated; no em or en dashes in new files

## 10. Not in Phase 1

LLM generation itself (Phase 2), usage metering (Phase 4), VO Library (Phase 4), projects list screen (moved to Phase 2 with real projects), notifications, direct posting.

# Kreyator

Web app that takes a short-form video from idea to script, assets, edit and render, review, schedule and publish, in one place.

Built on React Router 7 in SSR mode, Cloudflare Workers, and D1, bundled with Rsbuild.

## Docs

- [PRD](docs/PRD.md): product requirements, scope, phases, open questions
- [Use cases](docs/USE-CASES.md): actors, lifecycle, UC-01 to UC-17
- [LLD D1](docs/LLD-D1.md): frontend and Cloudflare Workers/D1 backend
- [Build plan](plan.md): phases, decisions still open, definition of done
- [Phase 1 plan](plan-phase-1.md): Cloudflare D1, auth, Settings, connectors
- [Design language](DESIGN.md): palette, type, layout rules

## Status

Phase 1. D1 (`kreyator-db`), Google sign-in (Better Auth), `/api/v1`, and Settings saved per user are in place. Connectors run on the server with Kreyator's own provider keys. Dashboard, Ideas, and Content Review read and write real data through `/api/v1/studio`: ideas, scripts with approval, and storyboards come from the connected LLM. With the user's ElevenLabs linked, a voice over step (TTS with timestamps) sets scene timing and subtitles; storyboards then render to a 1080x1920 MP4 with the voice in a Cloudflare Container (locally a Docker container) and are stored in R2. Publishing goes through the user's Tebar. Start Automation runs the whole chain one item at a time; Settings → Default proyek → Automation can skip script approval and publish without review.

## Development

```bash
cp .dev.vars.example .dev.vars   # then fill in the values
npm run db:migrate:local
npm run dev                      # http://localhost:4173
```

Without `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`, `/login` offers only the dev email sign-in (`DEV_EMAIL_LOGIN=1`). For Google, create an OAuth client with the redirect URI `http://localhost:4173/api/auth/callback/google`.

API smoke tests (throwaway users, cleaned up afterwards): `bash scripts/smoke-api.sh`; the connector and content flows run against a mock provider API with `bash scripts/smoke-mock.sh` (it backs up and restores `.dev.vars`).

## Connectors

Connectors run on the server, not on your computer. There is no runner to install.

- **Claude, ChatGPT, Gemini, DeepSeek, GLM** use Kreyator's own key, kept as a Worker secret. "Hubungkan" in Settings only switches the feature on for the user; usage counts against a quota (Phase 4). A connector whose secret is not set shows "Belum tersedia di server".
- **Tebar** and **ElevenLabs** use the user's own account. "Hubungkan" signs in on the provider's own page with OAuth 2.1 + PKCE (like a Claude.ai plugin): Tebar through dynamic client registration, ElevenLabs through a Client ID Metadata Document (`/oauth/client-metadata.json`, the client_id is its URL). Tokens are stored AES-GCM encrypted, refreshed automatically, and never returned to the browser. "Uji" checks the token read-only against both the REST API and the provider's MCP server. Pasting an API key stays as a fallback.
- Local ElevenLabs sign-in needs a public copy of the metadata document, because ElevenLabs cannot fetch localhost: set `ELEVENLABS_OAUTH_CLIENT_ID_URL` in `.dev.vars` to it. Production sets `PUBLIC_ORIGIN` and serves the document itself.

Secrets (`wrangler secret put <NAME>`, or `.dev.vars` locally):

| Name | Connector |
|---|---|
| `ANTHROPIC_API_KEY` | Claude |
| `OPENAI_API_KEY` | ChatGPT |
| `GEMINI_API_KEY` | Gemini |
| `DEEPSEEK_API_KEY` | DeepSeek |
| `ZAI_API_KEY` | GLM |
| `PUBLIC_ORIGIN` | Public app origin, for the OAuth client metadata document |
| `CONNECTOR_ENCRYPTION_KEY` | Encrypts users' own keys (Tebar). Use a long random string |

Optional model overrides: `ANTHROPIC_MODEL`, `OPENAI_MODEL`, `GEMINI_MODEL`, `DEEPSEEK_MODEL`, `GLM_MODEL`. "Putuskan" in Settings removes the user's connection (and their stored Tebar key).

## Render

`render/` is the render service: Node 22, Chromium, ffmpeg, and the `group-c-render` module (copied from `Shared/group-c-render/module`). It turns the HTML motion piece built by `server/render/piece.ts` into an MP4, with an SSIM stills check as the quality gate.

- Production: the `RenderContainer` Cloudflare Container (`standard-2`, max 2 instances, sleeps after 5 idle minutes). MP4s go to the R2 bucket `kreyator-media` (binding `MEDIA`).
- Local: run the same image and point the dev server at it:

```bash
docker build -t kreyator-render:dev render
docker run -d --name kreyator-render --cpus=1 --memory=6g -p 8080:8080 kreyator-render:dev
echo 'RENDER_URL=http://localhost:8080' >> .dev.vars   # then restart npm run dev
node scripts/render-sample.mjs fast-drop /tmp/sample.mp4   # render a sample without the app
```

Measured locally with 1 vCPU (the `standard-2` size): a 21 s video renders in about 67 s (export 9 s, compose 52 s), SSIM stills worst 0.997.

## Database

Migrations live in `migrations/` and are append-only. `npm run db:migrate:local` / `npm run db:migrate:remote`. The Better Auth tables (`0001_auth.sql`) come from `node scripts/gen-auth-sql.mjs`.

## Typegen

Generate types for your Cloudflare bindings in `wrangler.json`:

```sh
npm run cf-typegen
```

## Building for Production

Create a production build:

```bash
npm run build
```

## Previewing the Production Build

Preview the production build locally:

```bash
npm run preview
```

## Deployment

If you don't have a Cloudflare account, [create one here](https://dash.cloudflare.com/sign-up). Your Worker gets a free `*.workers.dev` subdomain you can rename later.

Build and deploy:

```sh
npm run build
npm run deploy
```

To deploy a preview URL, then promote it after verification:

```sh
npx wrangler versions upload
npx wrangler versions deploy
```

## Styling

Tailwind CSS v4 is wired through PostCSS. Component layer is shadcn/ui with the Aceternity registry (`@aceternity`), configured in `components.json`.

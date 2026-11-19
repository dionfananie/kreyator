# Kreyator

Web app that takes a short-form video from idea to script, assets, edit and render, review, schedule and publish, in one place.

Built on React Router 7 in SSR mode, Cloudflare Workers, and D1, bundled with Rsbuild.

## Docs

- [PRD](docs/PRD.md): product requirements, scope, phases, open questions
- [Use cases](docs/USE-CASES.md): actors, lifecycle, UC-01 to UC-17
- [LLD D1](docs/LLD-D1.md): frontend and Cloudflare Workers/D1 backend
- [Build plan](plan.md): phases, decisions still open, definition of done
- [Phase 1 plan](plan-phase-1.md): Cloudflare D1, auth, Settings, local runner
- [Design language](DESIGN.md): palette, type, layout rules

## Status

Phase 1. D1 (`kreyator-db`), Google sign-in (Better Auth), `/api/v1`, and Settings saved per user are in place. Connectors run through the Kreyator runner on your own computer. Dashboard and Ideas still use sample data.

## Development

```bash
cp .dev.vars.example .dev.vars   # then fill in the values
npm run db:migrate:local
npm run dev                      # http://localhost:4173
```

Without `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`, `/login` offers only the dev email sign-in (`DEV_EMAIL_LOGIN=1`). For Google, create an OAuth client with the redirect URI `http://localhost:4173/api/auth/callback/google`.

API smoke test (two throwaway users, cleaned up afterwards): `bash scripts/smoke-api.sh`.

## Kreyator runner

Claude, ChatGPT, and Gemini run through their own CLIs signed in with your subscription; DeepSeek, GLM, ElevenLabs, and Tebar use keys the runner stores in `~/.config/kreyator-runner` (owner-only). Nothing of that is sent to the server.

```bash
npm run runner -- pair <CODE> --url http://localhost:4173   # code from Settings > Connector
npm run runner -- start                                     # keep it running
npm run runner -- connect claude                            # or chatgpt, gemini, deepseek, glm, elevenlabs, tebar
npm run runner -- status
```

"Putuskan" in Settings stops Kreyator from using a provider. It does not log you out of the vendor CLI.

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

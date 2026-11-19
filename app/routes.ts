import {
	type RouteConfig,
	index,
	layout,
	route,
} from "@react-router/dev/routes";

export default [
	layout("routes/studio-layout.tsx", [
		index("routes/dashboard.tsx"),
		route("ideas", "routes/ideas.tsx"),
		route("review", "routes/review.tsx"),
		route("settings", "routes/settings.tsx"),
	]),
	route("login", "routes/login.tsx"),

	// Auth (Better Auth) and the JSON API.
	route("api/auth/*", "routes/api.auth.ts"),
	route("api/v1/me", "routes/api.v1.me.ts"),
	route("api/v1/settings", "routes/api.v1.settings.ts"),
	route("api/v1/connectors", "routes/api.v1.connectors.ts"),
	route("api/v1/connectors/:provider/:op", "routes/api.v1.connector-op.ts"),
	route("api/v1/runner-pairings", "routes/api.v1.runner-pairings.ts"),
	route("api/v1/runners/:id", "routes/api.v1.runners.ts"),
	route("api/v1/jobs/:id", "routes/api.v1.jobs.ts"),

	// Called by the Kreyator runner CLI (Bearer runner token).
	route("api/v1/runner/pair", "routes/api.v1.runner.pair.ts"),
	route("api/v1/runner/heartbeat", "routes/api.v1.runner.heartbeat.ts"),
	route("api/v1/runner/jobs/:id/result", "routes/api.v1.runner.job-result.ts"),

	// Content pipeline API (Hono): channels, contents, batches, production.
	route("api/v1/*", "routes/api.v1.catchall.ts"),

	route("api/voice-sample/:voiceId", "routes/api.voice-sample.ts"),
] satisfies RouteConfig;

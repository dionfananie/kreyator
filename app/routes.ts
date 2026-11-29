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
	// Public OAuth client metadata (ElevenLabs reads it to identify Kreyator).
	route("oauth/client-metadata.json", "routes/oauth.client-metadata.ts"),

	// Auth (Better Auth) and the JSON API.
	route("api/auth/*", "routes/api.auth.ts"),
	route("api/v1/me", "routes/api.v1.me.ts"),
	route("api/v1/settings", "routes/api.v1.settings.ts"),

	// Everything else under /api/v1 is the Hono API: connectors, channels,
	// contents, batches, production.
	route("api/v1/*", "routes/api.v1.catchall.ts"),

] satisfies RouteConfig;

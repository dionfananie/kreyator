import type { AppEnv } from "../../server/env";
import { clientMetadata } from "../../server/oauth";
import type { Route } from "./+types/oauth.client-metadata";

// Our OAuth Client ID Metadata Document (public, no sign-in). Providers that
// identify clients by URL (ElevenLabs) fetch it to learn our redirect URIs.
// Its client_id must equal the URL it is served from.
export function loader({ request, context }: Route.LoaderArgs) {
	const env = context.cloudflare.env as AppEnv;
	const origin = env.PUBLIC_ORIGIN || new URL(request.url).origin;
	const doc = clientMetadata(`${origin}/oauth/client-metadata.json`, [origin]);
	return Response.json(doc, {
		headers: { "Cache-Control": "public, max-age=300", "Access-Control-Allow-Origin": "*" },
	});
}

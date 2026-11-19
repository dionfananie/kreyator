import { requireViewer } from "../../server/auth";
import { requireSameOrigin } from "../../server/guard";
import { handle, json, methodNotAllowed } from "../../server/http";
import { createPairing } from "../../server/repositories/runners";
import type { Route } from "./+types/api.v1.runner-pairings";

export function action({ request, context }: Route.ActionArgs) {
	return handle(async () => {
		if (request.method !== "POST") methodNotAllowed();
		requireSameOrigin(request);
		const env = context.cloudflare.env;
		const viewer = await requireViewer(env, request);
		const pairing = await createPairing(env.DB, viewer.user.id);
		return json({ ...pairing, url: new URL(request.url).origin }, 201);
	});
}

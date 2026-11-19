import { requireViewer } from "../../server/auth";
import { requireSameOrigin } from "../../server/guard";
import { handle, json, methodNotAllowed } from "../../server/http";
import { revokeRunner } from "../../server/repositories/runners";
import type { Route } from "./+types/api.v1.runners";

export function action({ request, context, params }: Route.ActionArgs) {
	return handle(async () => {
		if (request.method !== "DELETE") methodNotAllowed();
		requireSameOrigin(request);
		const env = context.cloudflare.env;
		const viewer = await requireViewer(env, request);
		await revokeRunner(env.DB, viewer.user.id, params.id);
		return json({ ok: true });
	});
}

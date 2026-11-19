import { requireViewer } from "../../server/auth";
import { requireSameOrigin } from "../../server/guard";
import { handle, json, methodNotAllowed, readJson } from "../../server/http";
import {
	getSettings,
	updateSettings,
	validatePatch,
} from "../../server/repositories/settings";
import type { Route } from "./+types/api.v1.settings";

export function loader({ request, context }: Route.LoaderArgs) {
	return handle(async () => {
		const env = context.cloudflare.env;
		const viewer = await requireViewer(env, request);
		return json({ settings: await getSettings(env.DB, viewer.user.id) });
	});
}

export function action({ request, context }: Route.ActionArgs) {
	return handle(async () => {
		if (request.method !== "PATCH") methodNotAllowed();
		requireSameOrigin(request);
		const env = context.cloudflare.env;
		const viewer = await requireViewer(env, request);
		const patch = validatePatch(await readJson(request));
		const settings = await updateSettings(env.DB, viewer.user.id, patch);
		return json({ settings });
	});
}

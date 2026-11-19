import { requireViewer } from "../../server/auth";
import { handle, json } from "../../server/http";
import { getWorkspace } from "../../server/repositories/workspaces";
import type { Route } from "./+types/api.v1.me";

export function loader({ request, context }: Route.LoaderArgs) {
	return handle(async () => {
		const env = context.cloudflare.env;
		const viewer = await requireViewer(env, request);
		const workspace = await getWorkspace(env.DB, viewer.workspaceId);
		return json({ user: viewer.user, workspace });
	});
}

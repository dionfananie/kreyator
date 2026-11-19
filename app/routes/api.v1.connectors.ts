import { requireViewer } from "../../server/auth";
import { handle, json } from "../../server/http";
import { listConnectors } from "../../server/repositories/runners";
import type { Route } from "./+types/api.v1.connectors";

export function loader({ request, context }: Route.LoaderArgs) {
	return handle(async () => {
		const env = context.cloudflare.env;
		const viewer = await requireViewer(env, request);
		return json(await listConnectors(env.DB, viewer.user.id));
	});
}

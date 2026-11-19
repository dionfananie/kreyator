import { requireViewer } from "../../server/auth";
import { handle, json } from "../../server/http";
import { getJob } from "../../server/repositories/runners";
import type { Route } from "./+types/api.v1.jobs";

export function loader({ request, context, params }: Route.LoaderArgs) {
	return handle(async () => {
		const env = context.cloudflare.env;
		const viewer = await requireViewer(env, request);
		return json({ job: await getJob(env.DB, viewer.user.id, params.id) });
	});
}

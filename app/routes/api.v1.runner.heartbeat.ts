import { handle, json, methodNotAllowed, readJson } from "../../server/http";
import {
	heartbeat,
	parseReports,
	requireRunner,
} from "../../server/repositories/runners";
import type { Route } from "./+types/api.v1.runner.heartbeat";

export function action({ request, context }: Route.ActionArgs) {
	return handle(async () => {
		if (request.method !== "POST") methodNotAllowed();
		const db = context.cloudflare.env.DB;
		const auth = await requireRunner(db, request);
		const body = await readJson(request);
		const jobs = await heartbeat(db, auth, {
			version: typeof body.version === "string" ? body.version.slice(0, 20) : null,
			reports: parseReports(body.connectors),
		});
		return json({ jobs });
	});
}

import { handle, json, methodNotAllowed, readJson } from "../../server/http";
import {
	finishJob,
	parseReports,
	requireRunner,
} from "../../server/repositories/runners";
import type { Route } from "./+types/api.v1.runner.job-result";

export function action({ request, context, params }: Route.ActionArgs) {
	return handle(async () => {
		if (request.method !== "POST") methodNotAllowed();
		const db = context.cloudflare.env.DB;
		const auth = await requireRunner(db, request);
		const body = await readJson(request);
		const str = (v: unknown) => (typeof v === "string" ? v : null);
		const result =
			body.result && typeof body.result === "object"
				? (body.result as Record<string, unknown>)
				: null;
		await finishJob(db, auth, params.id, {
			ok: body.ok === true,
			result,
			errorCode: str(body.errorCode),
			errorMessage: str(body.errorMessage),
			report: parseReports(body.connector ? [body.connector] : [])[0] ?? null,
		});
		return json({ ok: true });
	});
}

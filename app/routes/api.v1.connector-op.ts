import { requireViewer } from "../../server/auth";
import { isConnectorId } from "../../server/connectors";
import { requireSameOrigin } from "../../server/guard";
import { ApiError, handle, json, methodNotAllowed } from "../../server/http";
import { createJob } from "../../server/repositories/runners";
import type { Route } from "./+types/api.v1.connector-op";

// POST /api/v1/connectors/:provider/test | disconnect -> 202 { jobId }

const OPS = {
	test: "connector.test",
	disconnect: "connector.disconnect",
} as const;

export function action({ request, context, params }: Route.ActionArgs) {
	return handle(async () => {
		if (request.method !== "POST") methodNotAllowed();
		requireSameOrigin(request);
		const env = context.cloudflare.env;
		const viewer = await requireViewer(env, request);
		if (!isConnectorId(params.provider))
			throw new ApiError(404, "CONNECTOR_NOT_FOUND", "Connector tidak dikenal.");
		const kind = OPS[params.op as keyof typeof OPS];
		if (!kind)
			throw new ApiError(404, "OPERATION_NOT_FOUND", "Operasi tidak dikenal.");
		const jobId = await createJob(env.DB, viewer.user.id, kind, {
			provider: params.provider,
		});
		return json({ jobId }, 202);
	});
}

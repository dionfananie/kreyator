import { ApiError, handle, json, methodNotAllowed, readJson } from "../../server/http";
import { redeemPairing } from "../../server/repositories/runners";
import type { Route } from "./+types/api.v1.runner.pair";

// Called by the runner CLI with a one-time code from Settings.

export function action({ request, context }: Route.ActionArgs) {
	return handle(async () => {
		if (request.method !== "POST") methodNotAllowed();
		const body = await readJson(request);
		if (typeof body.code !== "string" || !body.code.trim())
			throw new ApiError(422, "VALIDATION_FAILED", "code is required.");
		const str = (v: unknown) => (typeof v === "string" ? v : "");
		const result = await redeemPairing(context.cloudflare.env.DB, {
			code: body.code,
			name: str(body.name),
			platform: str(body.platform),
			version: str(body.version) || null,
		});
		return json(result, 201);
	});
}

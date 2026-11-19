// JSON responses and the stable error shape used by every /api/v1 route:
// { error: { code, message, fieldErrors?, retryable }, requestId }

export class ApiError extends Error {
	constructor(
		readonly status: number,
		readonly code: string,
		message: string,
		readonly retryable = false,
		readonly fieldErrors?: Record<string, string>,
	) {
		super(message);
	}
}

export const json = (data: unknown, status = 200) =>
	Response.json(data, {
		status,
		headers: { "Cache-Control": "no-store" },
	});

export function errorResponse(err: unknown): Response {
	const requestId = crypto.randomUUID();
	if (err instanceof Response) return err;
	if (err instanceof ApiError) {
		return json(
			{
				error: {
					code: err.code,
					message: err.message,
					fieldErrors: err.fieldErrors,
					retryable: err.retryable,
				},
				requestId,
			},
			err.status,
		);
	}
	console.error(`[${requestId}]`, err);
	return json(
		{
			error: {
				code: "INTERNAL",
				message: "Something went wrong on the server. Try again.",
				retryable: true,
			},
			requestId,
		},
		500,
	);
}

/** Runs a route handler and turns thrown ApiErrors into JSON error responses. */
export async function handle(fn: () => Promise<Response>): Promise<Response> {
	try {
		return await fn();
	} catch (err) {
		return errorResponse(err);
	}
}

export async function readJson<T = Record<string, unknown>>(
	request: Request,
): Promise<T> {
	try {
		const body = await request.json();
		if (body && typeof body === "object") return body as T;
	} catch {
		// fall through
	}
	throw new ApiError(400, "BAD_JSON", "The request body must be a JSON object.");
}

export function methodNotAllowed(): never {
	throw new ApiError(405, "METHOD_NOT_ALLOWED", "This method is not supported here.");
}

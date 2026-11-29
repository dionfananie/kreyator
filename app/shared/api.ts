// Typed fetch for /api/v1. Throws ApiRequestError with the server's stable error shape.

export class ApiRequestError extends Error {
	constructor(
		readonly status: number,
		readonly code: string,
		message: string,
		readonly retryable: boolean,
		readonly fieldErrors?: Record<string, string>,
	) {
		super(message);
	}
}

export async function api<T = unknown>(
	path: string,
	init: { method?: string; body?: unknown } = {},
): Promise<T> {
	let res: Response;
	// Files go as they are (FormData for uploads, a File/Blob as a raw body); everything else as JSON.
	const raw = init.body instanceof FormData || init.body instanceof Blob;
	try {
		res = await fetch(path, {
			method: init.method ?? "GET",
			headers: init.body && !raw ? { "Content-Type": "application/json" } : init.body instanceof Blob ? { "Content-Type": init.body.type || "application/octet-stream" } : undefined,
			body: init.body ? (raw ? (init.body as BodyInit) : JSON.stringify(init.body)) : undefined,
			credentials: "same-origin",
		});
	} catch {
		throw new ApiRequestError(0, "NETWORK", "Tidak ada koneksi ke server. Coba lagi.", true);
	}
	const data = (await res.json().catch(() => null)) as {
		error?: {
			code?: string;
			message?: string;
			retryable?: boolean;
			fieldErrors?: Record<string, string>;
		};
	} | null;
	if (!res.ok) {
		const e = data?.error;
		if (res.status === 401 && e?.code === "UNAUTHENTICATED") {
			window.location.assign("/login");
		}
		throw new ApiRequestError(
			res.status,
			e?.code ?? "HTTP_ERROR",
			e?.message ?? `Server menjawab ${res.status}.`,
			Boolean(e?.retryable),
			e?.fieldErrors,
		);
	}
	return data as T;
}

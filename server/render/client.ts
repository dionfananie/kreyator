import type { AppEnv } from "../env";
import { ApiError } from "../http";

/** Instances to spread renders over; keep equal to max_instances in wrangler.json. */
const INSTANCES = 2;
const BUSY_RETRIES = 6;

export interface RenderResult {
	bytes: ArrayBuffer;
	ms: number;
	frames: number;
	qaPass: boolean;
	qaMin: number | null;
	warnings: number;
}

/**
 * Sends one piece to the render service. In production this is the RENDER
 * Container binding (a Durable Object stub per instance); in `npm run dev` it
 * is RENDER_URL, the same image under `docker run`.
 */
export async function renderVideo(
	env: AppEnv,
	input: { html: string; durationSec: number; audioBase64?: string; audioExt?: "mp3" | "wav" },
): Promise<RenderResult> {
	const body = JSON.stringify({ ...input, fps: 30 });
	const init = (extra: Record<string, string> = {}): RequestInit => ({
		method: "POST",
		body,
		headers: { "Content-Type": "application/json", ...extra },
	});
	const call = async (attempt: number): Promise<Response> => {
		// RENDER_URL wins: `npm run dev` still exposes a RENDER binding, but without
		// the Container class behind it. Production leaves RENDER_URL unset.
		if (env.RENDER_URL)
			return fetch(
				`${env.RENDER_URL}/render`,
				init(env.RENDER_TOKEN ? { "X-Render-Token": env.RENDER_TOKEN } : {}),
			);
		if (env.RENDER) {
			// Spread over the instances; on a busy answer the next attempt tries another one.
			const name = `render-${(Math.floor(Math.random() * INSTANCES) + attempt) % INSTANCES}`;
			return env.RENDER.get(env.RENDER.idFromName(name)).fetch("http://render/render", init());
		}
		throw new ApiError(503, "RENDER_NOT_CONFIGURED", "Layanan render belum disiapkan di server.");
	};

	let res: Response | null = null;
	for (let attempt = 0; attempt <= BUSY_RETRIES; attempt++) {
		try {
			res = await call(attempt);
		} catch (err) {
			if (err instanceof ApiError) throw err;
			console.error("[render] unreachable", err);
			throw new ApiError(502, "RENDER_UNREACHABLE", "Layanan render tidak bisa dihubungi. Coba lagi.", true);
		}
		if (res.status !== 429) break;
		await new Promise((r) => setTimeout(r, 5_000 * (attempt + 1)));
	}
	if (!res || res.status === 429)
		throw new ApiError(503, "RENDER_BUSY", "Semua mesin render sedang sibuk. Coba lagi sebentar.", true);
	if (!res.ok) {
		const detail = await res.text().catch(() => "");
		console.error(`[render] service answered ${res.status}: ${detail.slice(0, 300)}`);
		throw new ApiError(502, "RENDER_FAILED", "Render gagal. Coba lagi.", true);
	}
	const h = (k: string) => res!.headers.get(k);
	return {
		bytes: await res.arrayBuffer(),
		ms: Number(h("X-Render-Ms") ?? 0),
		frames: Number(h("X-Render-Frames") ?? 0),
		qaPass: h("X-Render-Qa-Pass") !== "false",
		qaMin: h("X-Render-Qa-Min") ? Number(h("X-Render-Qa-Min")) : null,
		warnings: Number(h("X-Render-Warnings") ?? 0),
	};
}

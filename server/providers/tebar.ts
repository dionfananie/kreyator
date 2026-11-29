import { ApiError } from "../http";
import { probeMcp } from "./mcp";

export { probeMcp };

// Tebar REST client (https://docs.tebar.app/api). Every call uses the user's
// own key: Tebar posts to the user's own social accounts. The key is passed in,
// never stored or logged here. PROVIDER_BASE_URL points it at the test mock.

export type TebarPlatform =
	| "threads"
	| "instagram"
	| "facebook"
	| "tiktok"
	| "linkedin"
	| "youtube"
	| "x"
	| "telegram"
	| "discord"
	| "pinterest"
	| "linkedin_page";

export interface TebarAccount {
	id: string;
	platform: TebarPlatform;
	username: string | null;
	display_name: string | null;
	avatar_url: string | null;
	status: "active" | "expired" | "revoked";
	plan_suspended?: boolean;
}

export interface TebarTarget {
	id: string;
	account_id: string;
	platform: TebarPlatform;
	username: string | null;
	display_name: string | null;
	status: "pending" | "publishing" | "published" | "failed" | "canceled";
	permalink: string | null;
	error_code: string | null;
	error_message: string | null;
	published_at: string | null;
}

export interface TebarPost {
	id: string;
	status: "draft" | "scheduled" | "publishing" | "published" | "partial" | "failed" | "canceled";
	scheduled_at: string | null;
	targets: TebarTarget[];
}

export interface CreatePostInput {
	content: string;
	media_ids: string[];
	targets: { account_id: string; options?: Record<string, unknown> }[];
	scheduled_at?: string;
}

const base = (env: { PROVIDER_BASE_URL?: string }) =>
	`${env.PROVIDER_BASE_URL ?? "https://api.tebar.app"}/v1`;

/** Turns a Tebar error into a message the user can act on. 401 here is the user's own key. */
async function fail(res: Response, what: string): Promise<never> {
	let code = "tebar_error";
	let message = `Tebar menjawab ${res.status}.`;
	try {
		const body = (await res.json()) as { error?: { code?: string; message?: string } };
		code = body.error?.code ?? code;
		message = body.error?.message ?? message;
	} catch {
		// keep the defaults
	}
	if (res.status === 401)
		throw new ApiError(400, "TEBAR_KEY_REJECTED", "Tebar menolak kunci API-mu. Hubungkan ulang Tebar di Settings.");
	if (res.status === 403 && code === "insufficient_scope")
		throw new ApiError(400, "TEBAR_READ_ONLY_KEY", "Kunci Tebar-mu hanya bisa membaca. Buat kunci dengan akses baca dan tulis.");
	if (res.status === 429)
		throw new ApiError(429, "TEBAR_RATE_LIMITED", "Tebar sedang membatasi permintaan. Coba lagi sebentar.", true);
	throw new ApiError(
		res.status >= 500 ? 502 : 400,
		`TEBAR_${code.toUpperCase()}`,
		`${what}: ${message}`.slice(0, 400),
		res.status >= 500,
	);
}

async function call(env: { PROVIDER_BASE_URL?: string }, key: string, path: string, init: RequestInit = {}, timeoutMs = 30_000) {
	try {
		return await fetch(`${base(env)}${path}`, {
			...init,
			headers: { Authorization: `Bearer ${key}`, ...(init.headers ?? {}) },
			signal: AbortSignal.timeout(timeoutMs),
		});
	} catch {
		throw new ApiError(504, "TEBAR_UNREACHABLE", "Tidak bisa menghubungi Tebar. Coba lagi.", true);
	}
}

export async function listAccounts(env: { PROVIDER_BASE_URL?: string }, key: string): Promise<TebarAccount[]> {
	const res = await call(env, key, "/accounts");
	if (!res.ok) await fail(res, "Daftar akun Tebar gagal dimuat");
	const body = (await res.json()) as { data?: TebarAccount[] };
	return body.data ?? [];
}

/** TikTok privacy choices for one account. The user must pick one; it is never defaulted. */
export async function tiktokCreatorInfo(env: { PROVIDER_BASE_URL?: string }, key: string, accountId: string) {
	const res = await call(env, key, `/accounts/${encodeURIComponent(accountId)}/tiktok/creator-info`);
	if (!res.ok) return { privacyOptions: [] as string[], publicOnly: false, error: true };
	const body = (await res.json()) as Record<string, unknown> & { data?: Record<string, unknown> };
	const info = (body.data ?? body) as Record<string, unknown>;
	const opts = info.privacy_level_options;
	return {
		privacyOptions: Array.isArray(opts) ? opts.map(String) : [],
		publicOnly: info.video_public_only === true,
		error: false,
	};
}

/** Direct upload (raw body). Fine for our MP4s, which are a few MB; Tebar's direct limit is 100 MB. */
export async function uploadVideo(env: { PROVIDER_BASE_URL?: string }, key: string, bytes: ArrayBuffer, name: string) {
	if (bytes.byteLength > 95 * 1024 * 1024)
		throw new ApiError(413, "VIDEO_TOO_LARGE", "Video terlalu besar untuk diunggah ke Tebar sekaligus.");
	const res = await call(
		env,
		key,
		`/media/upload?name=${encodeURIComponent(name)}`,
		{ method: "POST", headers: { "Content-Type": "video/mp4" }, body: bytes },
		120_000,
	);
	if (!res.ok) await fail(res, "Upload video ke Tebar gagal");
	const media = (await res.json()) as { id: string; status?: string };
	if (!media.id) throw new ApiError(502, "TEBAR_BAD_RESPONSE", "Tebar tidak mengembalikan id media.", true);
	return media;
}

export async function createPost(
	env: { PROVIDER_BASE_URL?: string },
	key: string,
	input: CreatePostInput,
	idempotencyKey: string,
): Promise<TebarPost> {
	const res = await call(env, key, "/posts", {
		method: "POST",
		headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
		body: JSON.stringify(input),
	});
	if (!res.ok) await fail(res, "Tebar menolak post ini");
	return (await res.json()) as TebarPost;
}

export async function getPost(env: { PROVIDER_BASE_URL?: string }, key: string, postId: string): Promise<TebarPost> {
	const res = await call(env, key, `/posts/${encodeURIComponent(postId)}`);
	if (!res.ok) await fail(res, "Status post Tebar gagal dimuat");
	return (await res.json()) as TebarPost;
}

/**
 * Read-only check of Tebar's MCP server with a token: initialize, then list
 * tools. Never calls a tool. Used to confirm an OAuth token works there too.
 */
export const probeTebarMcp = (env: { PROVIDER_BASE_URL?: string }, token: string) =>
	probeMcp(`${env.PROVIDER_BASE_URL ?? "https://api.tebar.app"}/mcp`, token);

/** The per-platform flag that marks AI-generated content, where Tebar has one for a video post. */
export const AI_LABEL_OPTION: Partial<Record<TebarPlatform, string>> = {
	tiktok: "is_aigc",
	instagram: "is_ai_generated",
	youtube: "contains_synthetic_media",
	x: "made_with_ai",
	threads: "is_made_with_ai",
};

/** Platforms that can take one vertical MP4 as a post. */
export const VIDEO_PLATFORMS: readonly TebarPlatform[] = [
	"tiktok",
	"instagram",
	"youtube",
	"facebook",
	"threads",
	"x",
	"linkedin",
	"linkedin_page",
	"telegram",
	"discord",
];

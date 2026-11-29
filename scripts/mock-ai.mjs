// Mock provider API for the smoke tests. One server answers every connector:
//   POST */chat/completions   OpenAI-style (DeepSeek, GLM, OpenAI)
//   POST */v1/messages        Anthropic-style
//   GET  */v1/user            ElevenLabs
//   POST */v1/text-to-speech/:voice/with-timestamps   ElevenLabs TTS (silent MP3)
//   GET  */v1/me              Tebar (accepts only the key "good-tebar-key")
//   GET  /__stats             calls seen, for tests
// Usage: node scripts/mock-ai.mjs [port]
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";

const port = Number(process.argv[2] ?? 4999);
let captionCalls = 0;
let lastScriptPrompt = null;

/** Last prompt per step, so tests can check what the AI was told. */
const lastPrompts = {};
let lastSystem = null;

function answer(prompt) {
	if (prompt.includes("Reply with exactly")) return "OK";
	const kind = prompt.includes("video ideas")
		? "ideas"
		: prompt.includes("hook, the body")
			? "script"
			: prompt.includes("fresh post caption")
				? "caption"
				: prompt.includes("Split this into scenes")
					? "storyboard"
					: null;
	if (kind) lastPrompts[kind] = prompt;
	if (prompt.includes("video ideas"))
		return JSON.stringify({
			ideas: [1, 2, 3].map((n) => ({
				title: `Idea ${n}`,
				topic: `Angle ${n}`,
				hook: `Hook line ${n}`,
				keywords: ["sejarah", "fakta"],
				caption: `Caption ${n}`,
				durationSec: 30,
			})),
		});
	if (prompt.includes("hook, the body")) lastScriptPrompt = prompt;
	if (prompt.includes("hook, the body"))
		return JSON.stringify({ hook: "Hook", body: "Body text", cta: "Follow for more" });
	if (prompt.includes("fresh post caption")) {
		captionCalls += 1;
		return JSON.stringify({ caption: `Caption baru ${captionCalls}`, hashtags: ["sejarah", "#fakta unik"] });
	}
	if (prompt.includes("Split this into scenes"))
		return JSON.stringify({
			scenes: [
				{ narration: "Scene one", onScreenText: "One", visual: "City at night", seconds: 5 },
				{ narration: "Scene two", onScreenText: "", visual: "Close-up", seconds: 6 },
			],
		});
	return JSON.stringify({ error: "unknown prompt" });
}

const send = (res, status, body) => {
	res.statusCode = status;
	res.setHeader("Content-Type", "application/json");
	res.end(JSON.stringify(body));
};

// ---- Tebar (only with the key "good-tebar-key"; nothing is ever posted) ----
const TEBAR_ACCOUNTS = [
	{ id: "acc-tiktok", platform: "tiktok", username: "uji_tiktok", display_name: "Uji TikTok", avatar_url: null, status: "active" },
	{ id: "acc-ig", platform: "instagram", username: "uji_ig", display_name: "Uji IG", avatar_url: null, status: "active" },
	{ id: "acc-yt", platform: "youtube", username: null, display_name: "Uji YouTube", avatar_url: null, status: "active" },
	{ id: "acc-x-old", platform: "x", username: "uji_x", display_name: "Uji X", avatar_url: null, status: "expired" },
];
const tebarMedia = new Map();
const tebarPosts = new Map();

// ---- Tebar OAuth (dynamic registration + PKCE) and MCP, issuing the mock key ----
const oauthClients = new Map();
const oauthCodes = new Map();

// ---- ElevenLabs OAuth (client id = metadata URL, PKCE) and MCP, issuing "good-el-token" ----
function elevenOAuth(req, res, url, rawBody) {
	const u = new URL(url, "http://mock");
	if (req.method === "GET" && u.pathname === "/el/oauth/authorize") {
		const q = u.searchParams;
		if (!/^https:\/\//.test(q.get("client_id") ?? "") || q.get("code_challenge_method") !== "S256")
			return send(res, 400, { error: "invalid_client" });
		const code = `el-code-${oauthCodes.size + 1}`;
		oauthCodes.set(code, { client: q.get("client_id"), challenge: q.get("code_challenge"), redirect: q.get("redirect_uri") });
		res.statusCode = 302;
		res.setHeader("Location", `${q.get("redirect_uri")}?code=${code}&state=${encodeURIComponent(q.get("state"))}`);
		return res.end();
	}
	if (req.method === "POST" && u.pathname === "/el/oauth/token") {
		const f = new URLSearchParams(rawBody.toString());
		const c = oauthCodes.get(f.get("code"));
		oauthCodes.delete(f.get("code"));
		const challenge = createHash("sha256").update(f.get("code_verifier") ?? "").digest("base64url");
		if (!c || c.client !== f.get("client_id") || c.redirect !== f.get("redirect_uri") || c.challenge !== challenge)
			return send(res, 400, { error: "invalid_grant" });
		return send(res, 200, { access_token: "good-el-token", refresh_token: "el-refresh", expires_in: 3600, token_type: "Bearer" });
	}
	if (req.method === "POST" && u.pathname === "/v1/mcp") {
		if (req.headers.authorization !== "Bearer good-el-token") return send(res, 401, { error: "unauthorized" });
		const m = JSON.parse(rawBody.toString() || "{}");
		if (!m.id) {
			res.statusCode = 202;
			return res.end();
		}
		if (m.method === "initialize")
			return send(res, 200, { jsonrpc: "2.0", id: m.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "mock-elevenlabs" } } });
		if (m.method === "tools/list")
			return send(res, 200, { jsonrpc: "2.0", id: m.id, result: { tools: [{ name: "creative_generate_speech" }, { name: "creative_list_voices" }, { name: "account_get_usage" }] } });
		if (m.method === "tools/call" && m.params?.name === "creative_list_voices")
			return send(res, 200, {
				jsonrpc: "2.0",
				id: m.id,
				result: { content: [{ type: "text", text: JSON.stringify({ voices: [EL_VOICES[0], EL_VOICES[1], EL_VOICES[2]] }) }] },
			});
		return send(res, 200, { jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "not mocked" } });
	}
	return null;
}

const EL_VOICES = [
	{ voice_id: "v-own-1", name: "Suara Saya", category: "cloned", is_owner: true, labels: { gender: "male" }, preview_url: "https://example.test/own.mp3" },
	{ voice_id: "v-id-1", name: "Andi", category: "professional", is_owner: false, labels: { gender: "male", accent: "jakarta" }, verified_languages: [{ language: "id", accent: "jakarta", locale: "id-ID" }], preview_url: "https://example.test/andi.mp3" },
	{ voice_id: "v-lib-en", name: "Brian", category: "professional", is_owner: false, labels: { gender: "male", accent: "american" }, verified_languages: [{ language: "en", accent: "american" }], preview_url: "https://example.test/brian.mp3" },
	{ voice_id: "v-pre-1", name: "Rachel", category: "premade", labels: { gender: "female", age: "young", use_case: "narration" }, preview_url: "https://example.test/rachel.mp3" },
	{ voice_id: "v-pre-2", name: "Adam", category: "premade", labels: { gender: "male", descriptive: "deep" }, preview_url: "https://example.test/adam.mp3" },
];

/** ElevenLabs REST voices: API keys only, so an OAuth token has to fall back to MCP. */
function elevenVoices(req, res) {
	if (req.headers.authorization) return send(res, 401, { detail: "use an API key" });
	if (!req.headers["xi-api-key"] || req.headers["xi-api-key"] === "bad-el-key") return send(res, 401, { detail: "invalid key" });
	return send(res, 200, { voices: EL_VOICES, has_more: false, next_page_token: null });
}

// 90 s of real (silent) MP3, so the render container can mux it like a voice.
const SILENCE_MP3 = readFileSync(new URL("./fixtures/silence-90s.mp3", import.meta.url)).toString("base64");
let ttsCalls = 0;
let lastTts = null;
let lastPost = null;

/** ElevenLabs TTS with timestamps: 0.06 s per character, like a brisk narrator. */
function elevenSpeech(req, res, url, rawBody) {
	const auth = req.headers.authorization;
	const key = req.headers["xi-api-key"];
	if (auth ? auth !== "Bearer good-el-token" : !key || key === "bad-el-key")
		return send(res, 401, { detail: { status: "invalid_api_key" } });
	const voice = decodeURIComponent(/text-to-speech\/([^/]+)\//.exec(url)?.[1] ?? "");
	if (voice === "v-missing") return send(res, 404, { detail: { status: "voice_not_found" } });
	const req2 = JSON.parse(rawBody.toString() || "{}");
	const text = String(req2.text ?? "");
	if (!text.trim()) return send(res, 400, { detail: { status: "empty_text" } });
	ttsCalls += 1;
	lastTts = { voice, settings: req2.voice_settings ?? null };
	const chars = [...text];
	return send(res, 200, {
		audio_base64: SILENCE_MP3,
		alignment: {
			characters: chars,
			character_start_times_seconds: chars.map((_, i) => +(i * 0.06).toFixed(3)),
			character_end_times_seconds: chars.map((_, i) => +((i + 1) * 0.06).toFixed(3)),
		},
	});
}

// ---- GitHub (public repo "demo/skills" with two skills) ----
const GH_FILES = {
	"README.md": "# Demo skills\nTwo skills.",
	"skills/alpha/SKILL.md": "---\nname: alpha-explainer\ndescription: Explainer kolase koran untuk isu ekonomi.\n---\n# Alpha\nTulis 6 beat. Setiap angka wajib bersumber.",
	"skills/alpha/styles/look.md": "Gaya: kertas koran, judul serif, stabilo kuning.",
	"skills/alpha/scripts/render.mjs": "console.log('never read');",
	"skills/beta/SKILL.md": "---\nname: beta-whiteboard\ndescription: Papan tulis spidol.\n---\n# Beta\nGambar di whiteboard dengan spidol.",
};
function github(res, url) {
	const u = new URL(url, "http://mock");
	if (u.pathname === "/gh-api/repos/demo/skills") return send(res, 200, { default_branch: "main" });
	if (u.pathname === "/gh-api/repos/demo/skills/git/trees/main")
		return send(res, 200, {
			truncated: false,
			tree: [
				...Object.keys(GH_FILES).map((path) => ({ path, type: "blob", size: GH_FILES[path].length })),
				{ path: "skills", type: "tree" },
			],
		});
	const raw = /^\/gh-raw\/demo\/skills\/main\/(.+)$/.exec(u.pathname);
	if (raw && GH_FILES[decodeURIComponent(raw[1])] !== undefined) {
		res.statusCode = 200;
		res.setHeader("Content-Type", "text/plain");
		return res.end(GH_FILES[decodeURIComponent(raw[1])]);
	}
	return send(res, 404, { message: "Not Found" });
}

function tebarOAuth(req, res, url, rawBody) {
	const u = new URL(url, "http://mock");
	if (req.method === "POST" && u.pathname === "/oauth/register") {
		const body = JSON.parse(rawBody.toString() || "{}");
		if (!Array.isArray(body.redirect_uris) || !body.redirect_uris.length)
			return send(res, 400, { error: "invalid_redirect_uri" });
		const id = `mock-client-${oauthClients.size + 1}`;
		oauthClients.set(id, body.redirect_uris);
		return send(res, 201, { client_id: id, redirect_uris: body.redirect_uris, token_endpoint_auth_method: "none" });
	}
	if (req.method === "GET" && u.pathname === "/oauth/authorize") {
		const q = u.searchParams;
		// Kreyator caches its client id in the local database across mock restarts:
		// re-learn our own mock ids instead of rejecting them.
		if (!oauthClients.has(q.get("client_id")) && /^mock-client-\d+$/.test(q.get("client_id") ?? ""))
			oauthClients.set(q.get("client_id"), [q.get("redirect_uri")]);
		const uris = oauthClients.get(q.get("client_id"));
		if (!uris || !uris.includes(q.get("redirect_uri")) || q.get("code_challenge_method") !== "S256")
			return send(res, 400, { error: "invalid_request" });
		// The mock "user" approves at once.
		const code = `mock-code-${oauthCodes.size + 1}`;
		oauthCodes.set(code, { client: q.get("client_id"), challenge: q.get("code_challenge"), redirect: q.get("redirect_uri") });
		res.statusCode = 302;
		res.setHeader("Location", `${q.get("redirect_uri")}?code=${code}&state=${encodeURIComponent(q.get("state"))}`);
		return res.end();
	}
	if (req.method === "POST" && u.pathname === "/oauth/token") {
		const f = new URLSearchParams(rawBody.toString());
		if (f.get("grant_type") === "refresh_token")
			return f.get("refresh_token") === "mock-refresh"
				? send(res, 200, { access_token: "good-tebar-key", refresh_token: "mock-refresh", expires_in: 3600, token_type: "Bearer" })
				: send(res, 400, { error: "invalid_grant" });
		const c = oauthCodes.get(f.get("code"));
		oauthCodes.delete(f.get("code"));
		const challenge = createHash("sha256").update(f.get("code_verifier") ?? "").digest("base64url");
		if (!c || c.client !== f.get("client_id") || c.redirect !== f.get("redirect_uri") || c.challenge !== challenge)
			return send(res, 400, { error: "invalid_grant", error_description: "code, client, redirect or PKCE mismatch" });
		return send(res, 200, { access_token: "good-tebar-key", refresh_token: "mock-refresh", expires_in: 3600, token_type: "Bearer", scope: "read write" });
	}
	if (req.method === "POST" && u.pathname === "/mcp") {
		if (req.headers.authorization !== "Bearer good-tebar-key") return send(res, 401, { error: "unauthorized" });
		const m = JSON.parse(rawBody.toString() || "{}");
		if (!m.id) {
			res.statusCode = 202;
			return res.end();
		}
		res.setHeader("Mcp-Session-Id", "mock-session");
		if (m.method === "initialize")
			return send(res, 200, { jsonrpc: "2.0", id: m.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "mock-tebar" } } });
		if (m.method === "tools/list")
			return send(res, 200, { jsonrpc: "2.0", id: m.id, result: { tools: [{ name: "list_accounts" }, { name: "create_post" }] } });
		return send(res, 200, { jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "not mocked" } });
	}
	return null;
}

function tebar(req, res, url, rawBody) {
	if (req.headers.authorization !== "Bearer good-tebar-key")
		return send(res, 401, { error: { code: "invalid_api_key", message: "bad key" } });
	const path = url.split("?")[0];
	if (req.method === "GET" && path === "/v1/me") return send(res, 200, { id: "tebar-user" });
	if (req.method === "GET" && path === "/v1/accounts") return send(res, 200, { data: TEBAR_ACCOUNTS });
	if (req.method === "GET" && /^\/v1\/accounts\/[^/]+\/tiktok\/creator-info$/.test(path))
		return send(res, 200, { privacy_level_options: ["PUBLIC_TO_EVERYONE", "FOLLOWER_OF_CREATOR", "SELF_ONLY"], video_public_only: false });
	if (req.method === "POST" && path === "/v1/media/upload") {
		if (req.headers["content-type"] !== "video/mp4" || rawBody.length < 8 || rawBody.subarray(4, 8).toString() !== "ftyp")
			return send(res, 415, { error: { code: "raw_body_required", message: "send the raw mp4" } });
		const id = `media-${tebarMedia.size + 1}`;
		tebarMedia.set(id, rawBody.length);
		return send(res, 201, { id, type: "video", mime_type: "video/mp4", size_bytes: rawBody.length, status: "ready" });
	}
	if (req.method === "POST" && path === "/v1/posts") {
		const body = JSON.parse(rawBody.toString() || "{}");
		lastPost = body;
		const key = req.headers["idempotency-key"];
		if (key && tebarPosts.has(key)) return send(res, 200, tebarPosts.get(key));
		if (!body.media_ids?.every((m) => tebarMedia.has(m))) return send(res, 400, { error: { code: "media_required", message: "unknown media" } });
		for (const t of body.targets ?? []) {
			const acc = TEBAR_ACCOUNTS.find((a) => a.id === t.account_id);
			if (!acc) return send(res, 400, { error: { code: "validation_failed", message: "unknown account" } });
			if (acc.platform === "tiktok" && !t.options?.privacy_level)
				return send(res, 400, { error: { code: "tiktok_privacy_required", message: "privacy_level required" } });
			if (acc.platform === "youtube" && (!t.options?.title || typeof t.options?.made_for_kids !== "boolean"))
				return send(res, 400, { error: { code: "validation_failed", message: "title and made_for_kids required" } });
		}
		const id = `post-${tebarPosts.size + 1}`;
		const post = {
			id,
			status: body.scheduled_at ? "scheduled" : "publishing",
			scheduled_at: body.scheduled_at ?? null,
			content: body.content,
			targets: body.targets.map((t, i) => {
				const acc = TEBAR_ACCOUNTS.find((a) => a.id === t.account_id);
				return { id: `t-${i}`, account_id: acc.id, platform: acc.platform, username: acc.username, display_name: acc.display_name, status: "pending", permalink: null, error_code: null, error_message: null, published_at: null, options: t.options ?? {} };
			}),
		};
		tebarPosts.set(key ?? id, post);
		tebarPosts.set(id, post);
		return send(res, 201, post);
	}
	const m = /^\/v1\/posts\/([^/]+)$/.exec(path);
	if (req.method === "GET" && m) {
		const post = tebarPosts.get(m[1]);
		if (!post) return send(res, 404, { error: { code: "not_found", message: "no post" } });
		// The first read after posting finishes publishing (instantly, in the mock).
		if (post.status === "publishing") {
			post.status = "published";
			for (const t of post.targets) {
				t.status = "published";
				t.permalink = `https://example.test/${t.platform}/${post.id}`;
				t.published_at = new Date().toISOString();
			}
		}
		return send(res, 200, post);
	}
	return send(res, 404, { error: { code: "not_found", message: `not mocked: ${req.method} ${path}` } });
}

createServer((req, res) => {
	const chunks = [];
	req.on("data", (d) => chunks.push(d));
	req.on("end", () => {
		const url = req.url ?? "";
		const rawBody = Buffer.concat(chunks);
		const raw = rawBody.toString();
		if (req.method === "GET" && url.startsWith("/v2/voices")) return elevenVoices(req, res);
		if (req.method === "POST" && url.startsWith("/v1/text-to-speech/")) return elevenSpeech(req, res, url, rawBody);
		if (req.method === "GET" && (url.startsWith("/gh-api/") || url.startsWith("/gh-raw/"))) return github(res, url);
		if (req.method === "GET" && url === "/__stats") return send(res, 200, { ttsCalls, lastTts, lastPost, lastScriptPrompt, lastPrompts, lastSystem, posts: tebarPosts.size });
		if (url.startsWith("/el/") || url.startsWith("/v1/mcp")) {
			if (elevenOAuth(req, res, url, rawBody) !== null) return;
		}
		if (url.startsWith("/oauth/") || url.startsWith("/mcp")) {
			if (tebarOAuth(req, res, url, rawBody) !== null) return;
		}
		if (url.startsWith("/v1/") && !url.startsWith("/v1/user") && !url.startsWith("/v1/messages") && !url.startsWith("/v1/models"))
			return tebar(req, res, url, rawBody);
		if (req.method === "GET" && url.endsWith("/v1/user")) {
			// ElevenLabs: an API key in xi-api-key, or the mock OAuth token as Bearer.
			const auth = req.headers.authorization;
			if (auth && auth !== "Bearer good-el-token") return send(res, 401, { detail: "invalid token" });
			if (!auth && req.headers["xi-api-key"] === "bad-el-key") return send(res, 401, { detail: "invalid key" });
			return send(res, 200, { subscription: { tier: "free", character_count: 12, character_limit: 10000 } });
		}
		if (req.method === "GET" && url.endsWith("/v1/me"))
			return req.headers.authorization === "Bearer good-tebar-key"
				? send(res, 200, { id: "tebar-user" })
				: send(res, 401, { error: "bad key" });
		const body = JSON.parse(raw || "{}");
		if (url.endsWith("/v1/messages")) {
			const prompt = body.messages?.at(-1)?.content ?? "";
			return send(res, 200, { content: [{ type: "text", text: answer(prompt) }] });
		}
		if (url.endsWith("/chat/completions")) {
			const prompt = body.messages?.at(-1)?.content ?? "";
			const sys = body.messages?.find((m) => m.role === "system")?.content;
			if (sys && !prompt.includes("Reply with exactly")) lastSystem = sys;
			// A title with "Slow" answers after 3 s, so tests can cancel mid-job.
			const delay = prompt.includes("Slow") ? 3000 : 0;
			return setTimeout(
				() => send(res, 200, { choices: [{ message: { content: answer(prompt) } }] }),
				delay,
			);
		}
		send(res, 404, { error: "not mocked", url });
	});
}).listen(port, () => console.log(`mock provider API on :${port}`));

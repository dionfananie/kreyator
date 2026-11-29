import type { AIProvider } from "../ai/provider";
import { ApiError } from "../http";

// REST adapters for every connector. They take the key as an argument and never
// store or log it. Base URLs can be overridden with PROVIDER_BASE_URL so the
// smoke tests run against scripts/mock-ai.mjs.

export interface ProviderEnv {
	ANTHROPIC_API_KEY?: string;
	OPENAI_API_KEY?: string;
	GEMINI_API_KEY?: string;
	DEEPSEEK_API_KEY?: string;
	ZAI_API_KEY?: string;
	ELEVENLABS_API_KEY?: string;
	PROVIDER_BASE_URL?: string;
	/** Optional model overrides. Defaults are below. */
	ANTHROPIC_MODEL?: string;
	OPENAI_MODEL?: string;
	GEMINI_MODEL?: string;
	DEEPSEEK_MODEL?: string;
	GLM_MODEL?: string;
}

const PROMPT = "Reply with exactly the word OK and nothing else.";

async function call(url: string, init: RequestInit, name: string) {
	let res: Response;
	try {
		res = await fetch(url, { ...init, signal: AbortSignal.timeout(25_000) });
	} catch (err) {
		const timeout = err instanceof Error && err.name === "TimeoutError";
		throw new ApiError(
			504,
			timeout ? "PROVIDER_TIMEOUT" : "PROVIDER_UNREACHABLE",
			timeout ? `${name} tidak menjawab. Coba lagi.` : `Tidak bisa menghubungi ${name}. Coba lagi.`,
			true,
		);
	}
	if (res.status === 401 || res.status === 403) {
		// A rejected product key is our problem, not the user's.
		console.error(`[provider] ${name} rejected the configured key (${res.status})`);
		throw new ApiError(502, "PROVIDER_KEY_REJECTED", `${name} sedang bermasalah di sisi kami. Coba lagi nanti.`, true);
	}
	if (res.status === 429)
		throw new ApiError(429, "PROVIDER_RATE_LIMITED", `${name} sedang sibuk. Coba lagi.`, true);
	if (!res.ok)
		throw new ApiError(502, "PROVIDER_ERROR", `${name} menjawab ${res.status}. Coba lagi.`, true);
	return res;
}

type ChatCall = (key: string, prompt: { system: string; prompt: string }, maxTokens?: number) => Promise<string>;

function openAiCompatible(name: string, base: string, model: (env: ProviderEnv) => string) {
	const chat = (env: ProviderEnv): ChatCall => async (key, { system, prompt }, maxTokens) => {
		const res = await call(
			`${env.PROVIDER_BASE_URL ?? base}/chat/completions`,
			{
				method: "POST",
				headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
				body: JSON.stringify({
					model: model(env),
					...(maxTokens ? { max_tokens: maxTokens } : {}),
					messages: [
						{ role: "system", content: system },
						{ role: "user", content: prompt },
					],
				}),
			},
			name,
		);
		const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
		const text = body.choices?.[0]?.message?.content;
		if (!text) throw new ApiError(502, "PROVIDER_EMPTY", `${name} tidak mengembalikan jawaban.`, true);
		return text;
	};
	return chat;
}

const anthropicChat =
	(env: ProviderEnv): ChatCall =>
	async (key, { system, prompt }, maxTokens) => {
		const res = await call(
			`${env.PROVIDER_BASE_URL ?? "https://api.anthropic.com"}/v1/messages`,
			{
				method: "POST",
				headers: {
					"x-api-key": key,
					"anthropic-version": "2023-06-01",
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					model: env.ANTHROPIC_MODEL ?? "claude-sonnet-5-5",
					max_tokens: maxTokens ?? 4096,
					system,
					messages: [{ role: "user", content: prompt }],
				}),
			},
			"Claude",
		);
		const body = (await res.json()) as { content?: { type: string; text?: string }[] };
		const text = body.content?.find((c) => c.type === "text")?.text;
		if (!text) throw new ApiError(502, "PROVIDER_EMPTY", "Claude tidak mengembalikan jawaban.", true);
		return text;
	};

const geminiChat =
	(env: ProviderEnv): ChatCall =>
	async (key, { system, prompt }, maxTokens) => {
		const model = env.GEMINI_MODEL ?? "gemini-2.5-flash";
		const res = await call(
			`${env.PROVIDER_BASE_URL ?? "https://generativelanguage.googleapis.com"}/v1beta/models/${model}:generateContent`,
			{
				method: "POST",
				// The key goes in a header, never the query string (URLs get logged).
				headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
				body: JSON.stringify({
					systemInstruction: { parts: [{ text: system }] },
					contents: [{ role: "user", parts: [{ text: prompt }] }],
					...(maxTokens ? { generationConfig: { maxOutputTokens: maxTokens } } : {}),
				}),
			},
			"Gemini",
		);
		const body = (await res.json()) as {
			candidates?: { content?: { parts?: { text?: string }[] } }[];
		};
		const text = body.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("");
		if (!text) throw new ApiError(502, "PROVIDER_EMPTY", "Gemini tidak mengembalikan jawaban.", true);
		return text;
	};

const LLM_CHATS: Record<string, (env: ProviderEnv) => ChatCall> = {
	claude: anthropicChat,
	chatgpt: openAiCompatible("OpenAI", "https://api.openai.com/v1", (e) => e.OPENAI_MODEL ?? "gpt-4.1-mini"),
	gemini: geminiChat,
	deepseek: openAiCompatible("DeepSeek", "https://api.deepseek.com", (e) => e.DEEPSEEK_MODEL ?? "deepseek-chat"),
	glm: openAiCompatible("GLM", "https://api.z.ai/api/paas/v4", (e) => e.GLM_MODEL ?? "glm-4.5-flash"),
};

/** The AIProvider the pipeline uses for one LLM connector, with the product key. */
export function llmProvider(id: string, key: string, env: ProviderEnv): AIProvider {
	const chat = LLM_CHATS[id]?.(env);
	if (!chat) throw new ApiError(400, "NOT_AN_LLM", "Ini bukan connector LLM.");
	return { generateText: (input) => chat(key, input) };
}

/** One real, tiny call that proves the key works. Returns a short message. */
export async function verify(
	id: string,
	key: string,
	env: ProviderEnv,
	opts: { bearer?: boolean } = {},
): Promise<string> {
	const chat = LLM_CHATS[id]?.(env);
	if (chat) {
		const reply = await chat(key, { system: PROMPT, prompt: PROMPT }, 16);
		return `Menjawab: ${reply.trim().slice(0, 60)}`;
	}
	if (id === "elevenlabs") {
		// The user's own account: an API key goes in xi-api-key, an OAuth token as Bearer.
		const base = env.PROVIDER_BASE_URL ?? "https://api.elevenlabs.io";
		let res: Response;
		try {
			res = await fetch(`${base}/v1/user`, {
				headers: opts.bearer ? { Authorization: `Bearer ${key}` } : { "xi-api-key": key },
				signal: AbortSignal.timeout(20_000),
			});
		} catch {
			throw new ApiError(504, "PROVIDER_UNREACHABLE", "Tidak bisa menghubungi ElevenLabs. Coba lagi.", true);
		}
		if (res.status === 401 || res.status === 403)
			throw new ApiError(
				400,
				"KEY_REJECTED",
				opts.bearer ? "REST ElevenLabs menolak token OAuth." : "ElevenLabs menolak kunci ini. Periksa lagi kuncinya.",
			);
		if (!res.ok) throw new ApiError(502, "PROVIDER_ERROR", `ElevenLabs menjawab ${res.status}. Coba lagi.`, true);
		const body = (await res.json().catch(() => ({}))) as {
			subscription?: { tier?: string; character_count?: number; character_limit?: number };
		};
		const sub = body.subscription;
		return sub ? `Paket ${sub.tier}, ${sub.character_count}/${sub.character_limit} karakter` : "Kunci diterima";
	}
	if (id === "tebar") {
		let res: Response;
		try {
			res = await fetch(`${env.PROVIDER_BASE_URL ?? "https://api.tebar.app"}/v1/me`, {
				headers: { Authorization: `Bearer ${key}` },
				signal: AbortSignal.timeout(20_000),
			});
		} catch {
			throw new ApiError(504, "PROVIDER_UNREACHABLE", "Tidak bisa menghubungi Tebar. Coba lagi.", true);
		}
		// Tebar uses the user's own key, so a rejection IS the user's to fix.
		if (res.status === 401 || res.status === 403)
			throw new ApiError(400, "KEY_REJECTED", "Tebar menolak kunci ini. Periksa lagi kuncinya.");
		if (!res.ok) throw new ApiError(502, "PROVIDER_ERROR", `Tebar menjawab ${res.status}. Coba lagi.`, true);
		return "Kunci diterima";
	}
	throw new ApiError(404, "UNKNOWN_PROVIDER", "Connector tidak dikenal.");
}

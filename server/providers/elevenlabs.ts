import { ApiError } from "../http";
import { mcpSession } from "./mcp";

// The voices of the user's own ElevenLabs account. REST first (GET /v2/voices);
// if the REST API refuses an OAuth token, the same list comes from ElevenLabs'
// MCP server (the creative_list_voices tool), which those tokens are made for.

export interface VoiceView {
	voiceId: string;
	name: string;
	/** Short label for the picker, built from the voice's labels. */
	tone: string;
	category: string;
	description?: string;
	/** Public sample clip from ElevenLabs, playable without a key. */
	previewUrl?: string;
	/** Speaks Indonesian (verified language, language label or Indonesian accent). */
	indonesian: boolean;
	/** The user's own voice (cloned, generated, professional). */
	own: boolean;
}

interface RawVoice {
	is_owner?: boolean | null;
	verified_languages?: { language?: string | null; accent?: string | null; locale?: string | null }[] | null;
	voice_id?: string;
	voiceId?: string;
	id?: string;
	name?: string;
	category?: string;
	description?: string | null;
	preview_url?: string | null;
	previewUrl?: string | null;
	labels?: Record<string, string | null | undefined> | null;
}

const MAX_PAGES = 5;

const ID_RE = /\b(id|ind|indonesian?|bahasa|jakarta|javanese|jawa|sundanese|sunda|betawi|medan|balinese)\b|indonesia/i;

/** True when ElevenLabs marks the voice as Indonesian in any of its fields. */
export function isIndonesian(v: RawVoice) {
	const l = v.labels ?? {};
	const langs = (v.verified_languages ?? []).flatMap((x) => [x.language, x.locale, x.accent]);
	if (langs.some((x) => typeof x === "string" && /^(id|ind)([-_]|$)|indonesia/i.test(x))) return true;
	if ([l.language, l.accent, l.locale].some((x) => typeof x === "string" && ID_RE.test(x))) return true;
	return /indonesia|bahasa/i.test(`${v.name ?? ""} ${v.description ?? ""}`);
}

const OWN = new Set(["cloned", "generated"]);

function toView(v: RawVoice): VoiceView | null {
	const voiceId = v.voice_id ?? v.voiceId ?? v.id;
	if (!voiceId || !v.name) return null;
	const l = v.labels ?? {};
	const tone = [l.gender, l.age, l.accent, l.descriptive ?? l.description, l.use_case]
		.filter((x): x is string => typeof x === "string" && x.trim().length > 0)
		.map((x) => x.replace(/_/g, " "))
		.slice(0, 3)
		.join(" · ");
	return {
		voiceId,
		name: v.name,
		tone: tone || (v.category ?? "voice"),
		category: v.category ?? "voice",
		description: v.description ?? undefined,
		previewUrl: v.preview_url ?? v.previewUrl ?? undefined,
		indonesian: isIndonesian(v),
		// Voice Library voices added to the account are not the user's own: trust is_owner when present.
		own: typeof v.is_owner === "boolean" ? v.is_owner : OWN.has(v.category ?? ""),
	};
}

/**
 * Voices fit for Indonesian narration: Indonesian voices, plus the user's own
 * voices (a clone of the creator speaks whatever they recorded). Stock English
 * voices are left out.
 */
export const indonesianVoices = (voices: VoiceView[]) => voices.filter((v) => v.indonesian || v.own);

/** Finds the first array of voice-like objects in a tool answer of unknown shape. */
function findVoices(x: unknown, depth = 0): RawVoice[] | null {
	if (depth > 4 || !x || typeof x !== "object") return null;
	if (Array.isArray(x))
		return x.length && x.every((v) => v && typeof v === "object" && ("voice_id" in v || "voiceId" in v))
			? (x as RawVoice[])
			: null;
	for (const v of Object.values(x)) {
		const hit = findVoices(v, depth + 1);
		if (hit) return hit;
	}
	return null;
}

async function viaRest(base: string, headers: Record<string, string>) {
	const out: VoiceView[] = [];
	let token: string | null = null;
	for (let page = 0; page < MAX_PAGES; page++) {
		const qs = new URLSearchParams({ page_size: "100", ...(token ? { next_page_token: token } : {}) });
		let res: Response;
		try {
			res = await fetch(`${base}/v2/voices?${qs}`, { headers, signal: AbortSignal.timeout(20_000) });
		} catch {
			throw new ApiError(504, "PROVIDER_UNREACHABLE", "Tidak bisa menghubungi ElevenLabs. Coba lagi.", true);
		}
		if (res.status === 401 || res.status === 403) return { rejected: true as const, voices: out };
		if (!res.ok) throw new ApiError(502, "PROVIDER_ERROR", `ElevenLabs menjawab ${res.status}. Coba lagi.`, true);
		const body = (await res.json()) as { voices?: RawVoice[]; has_more?: boolean; next_page_token?: string | null };
		for (const v of body.voices ?? []) {
			const view = toView(v);
			if (view) out.push(view);
		}
		if (!body.has_more || !body.next_page_token) break;
		token = body.next_page_token;
	}
	return { rejected: false as const, voices: out };
}

async function viaMcp(base: string, token: string) {
	try {
		const s = await mcpSession(`${base}/v1/mcp`, token);
		const answer = await s.callTool("creative_list_voices", {});
		let parsed: unknown = answer.structured;
		if (!parsed && answer.text) {
			try {
				parsed = JSON.parse(answer.text);
			} catch {
				parsed = null;
			}
		}
		const raw = findVoices(parsed) ?? [];
		return raw.map(toView).filter((v): v is VoiceView => v !== null);
	} catch (err) {
		console.error("[elevenlabs] MCP voice list failed", err instanceof Error ? err.message : err);
		throw new ApiError(502, "VOICES_UNAVAILABLE", "Daftar suara ElevenLabs tidak bisa dimuat. Coba lagi.", true);
	}
}

export async function listVoices(
	env: { PROVIDER_BASE_URL?: string },
	cred: { token: string; kind: "oauth" | "key" },
): Promise<{ voices: VoiceView[]; via: "rest" | "mcp" }> {
	const base = env.PROVIDER_BASE_URL ?? "https://api.elevenlabs.io";
	const headers: Record<string, string> =
		cred.kind === "oauth" ? { Authorization: `Bearer ${cred.token}` } : { "xi-api-key": cred.token };
	const rest = await viaRest(base, headers);
	if (!rest.rejected) return { voices: sortVoices(rest.voices), via: "rest" };
	if (cred.kind !== "oauth")
		throw new ApiError(400, "KEY_REJECTED", "ElevenLabs menolak kunci ini. Hubungkan ulang di Settings.");
	return { voices: sortVoices(await viaMcp(base, cred.token)), via: "mcp" };
}

/** ElevenLabs voice_settings: how a voice delivers (see the VO styles in presets). */
export interface VoiceSettings {
	stability: number;
	similarity_boost: number;
	style: number;
	speed: number;
	use_speaker_boost: boolean;
}

export interface SpeechAlignment {
	characters: string[];
	character_start_times_seconds: number[];
	character_end_times_seconds: number[];
}

/**
 * Text to speech with per-character timing, from the user's own account.
 * One call for the whole narration, so scene lengths and subtitle cues can be
 * cut from the real audio instead of guessed.
 */
export async function speakWithTimestamps(
	env: { PROVIDER_BASE_URL?: string },
	cred: { token: string; kind: "oauth" | "key" },
	voiceId: string,
	text: string,
	voiceSettings?: VoiceSettings,
): Promise<{ audio: Uint8Array; alignment: SpeechAlignment }> {
	const base = env.PROVIDER_BASE_URL ?? "https://api.elevenlabs.io";
	const auth: Record<string, string> =
		cred.kind === "oauth" ? { Authorization: `Bearer ${cred.token}` } : { "xi-api-key": cred.token };
	let res: Response;
	try {
		res = await fetch(
			`${base}/v1/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps?output_format=mp3_44100_128`,
			{
				method: "POST",
				headers: { ...auth, "Content-Type": "application/json" },
				body: JSON.stringify({
					text,
					model_id: "eleven_multilingual_v2",
					...(voiceSettings ? { voice_settings: voiceSettings } : {}),
				}),
				signal: AbortSignal.timeout(120_000),
			},
		);
	} catch {
		throw new ApiError(504, "PROVIDER_UNREACHABLE", "Tidak bisa menghubungi ElevenLabs. Coba lagi.", true);
	}
	if (!res.ok) {
		const detail = await res.text().catch(() => "");
		if (/quota_exceeded|insufficient/i.test(detail))
			throw new ApiError(402, "VOICE_QUOTA", "Kredit ElevenLabs-mu tidak cukup untuk voice over ini.");
		if (res.status === 401 || res.status === 403)
			throw new ApiError(
				400,
				"KEY_REJECTED",
				cred.kind === "oauth"
					? "ElevenLabs menolak login OAuth untuk text-to-speech. Hubungkan ElevenLabs dengan kunci API di Settings."
					: "ElevenLabs menolak kunci ini. Hubungkan ulang di Settings.",
			);
		if (res.status === 404) throw new ApiError(400, "VOICE_NOT_FOUND", "Suara ini tidak ada di akun ElevenLabs-mu. Pilih suara lain.");
		if (res.status === 429) throw new ApiError(429, "PROVIDER_RATE_LIMITED", "ElevenLabs sedang sibuk. Coba lagi.", true);
		throw new ApiError(502, "PROVIDER_ERROR", `ElevenLabs menjawab ${res.status}. Coba lagi.`, true);
	}
	const body = (await res.json()) as { audio_base64?: string; alignment?: SpeechAlignment | null };
	if (!body.audio_base64) throw new ApiError(502, "PROVIDER_EMPTY", "ElevenLabs tidak mengembalikan audio.", true);
	const audio = Uint8Array.from(atob(body.audio_base64), (c) => c.charCodeAt(0));
	return {
		audio,
		alignment: body.alignment ?? { characters: [], character_start_times_seconds: [], character_end_times_seconds: [] },
	};
}

/** The user's own voices (cloned, generated) first, then the rest by name. */
const sortVoices = (v: VoiceView[]) =>
	[...v].sort(
		(a, b) => Number(b.own) - Number(a.own) || a.name.localeCompare(b.name),
	);

import {
	ELEVENLABS_DEFAULT_VOICES,
	VO_STYLE_TEMPLATES,
} from "../features/studio/presets";
import type { Route } from "./+types/api.voice-sample";

// Streams the public ElevenLabs preview clip of one known voice. The API key
// stays in the Worker; the browser only receives audio.

const ALLOWED = new Set([
	...VO_STYLE_TEMPLATES.map((v) => v.elevenLabsVoiceId),
	...ELEVENLABS_DEFAULT_VOICES.map((v) => v.voiceId),
]);

function fail(
	status: number,
	code: string,
	message: string,
	retryable: boolean,
) {
	return Response.json({ error: { code, message, retryable } }, { status });
}

export async function loader({ params, context }: Route.LoaderArgs) {
	const voiceId = params.voiceId;
	if (!ALLOWED.has(voiceId)) {
		return fail(
			404,
			"VOICE_NOT_FOUND",
			"This voice is not in the sample list.",
			false,
		);
	}

	const env = context.cloudflare.env as unknown as {
		ELEVENLABS_API_KEY?: string;
	};
	if (!env.ELEVENLABS_API_KEY) {
		return fail(
			503,
			"ELEVENLABS_NOT_CONFIGURED",
			"Voice samples need ELEVENLABS_API_KEY on the server (see .dev.vars).",
			false,
		);
	}

	try {
		const meta = await fetch(
			`https://api.elevenlabs.io/v1/voices/${encodeURIComponent(voiceId)}`,
			{ headers: { "xi-api-key": env.ELEVENLABS_API_KEY } },
		);
		if (meta.status === 401) {
			return fail(
				502,
				"ELEVENLABS_KEY_REJECTED",
				"ElevenLabs rejected the server API key (401).",
				false,
			);
		}
		if (!meta.ok) {
			return fail(
				502,
				"ELEVENLABS_ERROR",
				`ElevenLabs answered ${meta.status}.`,
				meta.status >= 500,
			);
		}
		const { preview_url: previewUrl } = (await meta.json()) as {
			preview_url?: string;
		};
		if (!previewUrl) {
			return fail(
				404,
				"NO_PREVIEW",
				"ElevenLabs has no sample clip for this voice.",
				false,
			);
		}

		const clip = await fetch(previewUrl);
		if (!clip.ok || !clip.body) {
			return fail(
				502,
				"PREVIEW_FETCH_FAILED",
				"The sample clip could not be downloaded.",
				true,
			);
		}
		return new Response(clip.body, {
			headers: {
				"Content-Type": clip.headers.get("Content-Type") ?? "audio/mpeg",
				"Cache-Control": "public, max-age=86400",
			},
		});
	} catch {
		return fail(
			504,
			"ELEVENLABS_UNREACHABLE",
			"Could not reach ElevenLabs. Try again.",
			true,
		);
	}
}

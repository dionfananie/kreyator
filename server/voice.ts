import type { SpeechAlignment } from "./providers/elevenlabs";

// Turns one narration audio's character timing into scene lengths and
// subtitle cues, so the render follows the real voice instead of guesses.

export interface VoiceTiming {
	durationSec: number;
	/** Seconds each scene lasts on screen (sums to durationSec). */
	sceneSeconds: number[];
	/** [startSec, endSec, text] subtitle cues, a few words each. */
	cues: [number, number, string][];
}

/** Narration of every scene joined the way it is sent to TTS. */
export const joinNarration = (narrations: string[]) => narrations.map((n) => n.trim()).join(" ");

const TAIL_SEC = 0.6;
const WORDS_PER_CUE = 5;

export function timingFromAlignment(narrations: string[], a: SpeechAlignment, audioSec?: number): VoiceTiming {
	const text = joinNarration(narrations);
	const starts = a.character_start_times_seconds ?? [];
	const ends = a.character_end_times_seconds ?? [];
	const n = starts.length;
	const last = n ? ends[n - 1] : 0;
	const total = Math.max(audioSec ?? 0, last) + TAIL_SEC;
	// Map an index in our text to the alignment; scale when ElevenLabs normalized the text.
	const idx = (i: number) => (n === text.length ? i : Math.min(n - 1, Math.round((i * (n - 1)) / Math.max(1, text.length - 1))));
	const at = (i: number) => (n ? starts[idx(i)] : (i / Math.max(1, text.length)) * total);
	const endAt = (i: number) => (n ? ends[idx(i)] : ((i + 1) / Math.max(1, text.length)) * total);

	// Character range of each scene in the joined text.
	const ranges: [number, number][] = [];
	let pos = 0;
	for (const raw of narrations) {
		const s = raw.trim();
		ranges.push([pos, pos + Math.max(0, s.length - 1)]);
		pos += s.length + 1;
	}
	const sceneStarts = ranges.map(([s], i) => (i === 0 ? 0 : at(s)));
	const sceneSeconds = sceneStarts.map((s, i) =>
		Math.max(1, +(((i + 1 < sceneStarts.length ? sceneStarts[i + 1] : total) - s)).toFixed(2)),
	);

	// Word cues: group words, time them by their first and last character.
	const cues: [number, number, string][] = [];
	const words: { w: string; s: number; e: number }[] = [];
	const re = /\S+/g;
	for (let m = re.exec(text); m; m = re.exec(text)) words.push({ w: m[0], s: m.index, e: m.index + m[0].length - 1 });
	for (let i = 0; i < words.length; i += WORDS_PER_CUE) {
		const group = words.slice(i, i + WORDS_PER_CUE);
		const start = at(group[0].s);
		const end = endAt(group[group.length - 1].e);
		cues.push([+start.toFixed(2), +Math.max(end, start + 0.3).toFixed(2), group.map((g) => g.w).join(" ")]);
	}
	return { durationSec: +sceneSeconds.reduce((x, y) => x + y, 0).toFixed(2), sceneSeconds, cues };
}

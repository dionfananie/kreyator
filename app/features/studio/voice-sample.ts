import { useSyncExternalStore } from "react";

type Status = "idle" | "loading" | "playing" | "error";
interface State {
	id: string | null;
	status: Status;
	error: string | null;
}

// One clip at a time across the whole app.
let state: State = { id: null, status: "idle", error: null };
let audio: HTMLAudioElement | null = null;
let token = 0;
const listeners = new Set<() => void>();

function set(next: State) {
	state = next;
	listeners.forEach((l) => l());
}

function stop() {
	token += 1;
	audio?.pause();
	audio = null;
	set({ id: null, status: "idle", error: null });
}

/** Plays a voice sample from its public ElevenLabs preview URL (or any audio URL). */
export async function toggleSample(voiceId: string, previewUrl?: string) {
	if (
		state.id === voiceId &&
		state.status !== "error" &&
		state.status !== "idle"
	) {
		stop();
		return;
	}
	audio?.pause();
	audio = null;
	const mine = ++token;
	set({ id: voiceId, status: "loading", error: null });
	try {
		const url = previewUrl;
		if (!url) throw new Error("Suara ini tidak punya contoh dari ElevenLabs.");
		if (mine !== token) return;
		const el = new Audio(url);
		el.onended = () => {
			if (mine === token) set({ id: null, status: "idle", error: null });
		};
		audio = el;
		await el.play();
		if (mine === token) set({ id: voiceId, status: "playing", error: null });
	} catch (e) {
		if (mine !== token) return;
		const message =
			e instanceof DOMException && e.name === "NotAllowedError"
				? "The browser blocked playback. Click play again."
				: e instanceof Error
					? e.message
					: "Sample failed.";
		set({ id: voiceId, status: "error", error: message });
	}
}

const subscribe = (l: () => void) => {
	listeners.add(l);
	return () => listeners.delete(l);
};

const server: State = { id: null, status: "idle", error: null };

export function useSampleState() {
	return useSyncExternalStore(
		subscribe,
		() => state,
		() => server,
	);
}

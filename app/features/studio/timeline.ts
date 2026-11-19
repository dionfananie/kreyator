import type { SceneClip } from "./types";

export interface SceneTimingWindow {
	scene: SceneClip;
	index: number;
	startSec: number;
	endSec: number;
}

export function getSceneTimelineLayout(scenes: SceneClip[]): {
	windows: SceneTimingWindow[];
	totalDurationSec: number;
} {
	let cursor = 0;
	const windows = scenes.map((scene, index) => {
		const startSec = cursor;
		const endSec = cursor + scene.durationSec;
		cursor = endSec;
		return { scene, index, startSec, endSec };
	});
	return { windows, totalDurationSec: Math.max(0.5, cursor) };
}

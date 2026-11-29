import { useEffect, useSyncExternalStore } from "react";

import { api } from "../../shared/api";
import { VIDEO_STYLE_TEMPLATES } from "./presets";
import type { TemplateLook, VideoStyleTemplate } from "./types";

// Video templates = the built-in Kreyator skills plus the user's own templates
// (from a skill file or a GitHub repo). One shared list for every screen.

/** A user template as the API returns it. */
export interface CustomTemplateView {
	id: string;
	name: string;
	description: string;
	look: TemplateLook;
	source: "upload" | "github";
	sourceUrl: string | null;
	files: string[];
	exampleUrl: string | null;
	skillChars: number;
	skillPreview: string;
	createdAt: number;
}

const base = (look: TemplateLook) => VIDEO_STYLE_TEMPLATES.find((t) => t.look === look) ?? VIDEO_STYLE_TEMPLATES[0];

/** A user template in the shape the studio screens use; motion defaults come from its look. */
export function fromCustom(c: CustomTemplateView): VideoStyleTemplate {
	const b = base(c.look);
	return {
		...b,
		id: c.id,
		name: c.name,
		tagline: c.description || `Template dari ${c.source === "github" ? "GitHub" : "file"} · gaya ${b.name}`,
		description: c.description,
		source: c.source,
		sourceUrl: c.sourceUrl,
		skill: c.skillPreview,
		exampleVideoUrl: c.exampleUrl,
		previewImageUrl: c.exampleUrl ? "" : b.previewImageUrl,
	};
}

let custom: VideoStyleTemplate[] = [];
let customRaw: CustomTemplateView[] = [];
let loaded = false;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();
let snapshot: VideoStyleTemplate[] = VIDEO_STYLE_TEMPLATES;

function publish() {
	snapshot = [...VIDEO_STYLE_TEMPLATES, ...custom];
	listeners.forEach((l) => l());
}

/** Built-in plus the user's templates (the user's appear once loaded). */
export const allVideoTemplates = () => snapshot;

/** The template with this id; unknown or old ids fall back to the first built-in. */
export const findVideoTemplate = (id: string | null | undefined) =>
	snapshot.find((t) => t.id === id) ?? VIDEO_STYLE_TEMPLATES[0];

export function setCustomTemplates(list: CustomTemplateView[]) {
	customRaw = list;
	custom = list.map(fromCustom);
	loaded = true;
	publish();
}

export const customTemplates = () => customRaw;

export function reloadVideoTemplates() {
	loading = api<{ custom: CustomTemplateView[] }>("/api/v1/templates")
		.then((r) => setCustomTemplates(r.custom))
		.catch(() => undefined)
		.finally(() => {
			loading = null;
		});
	return loading;
}

const subscribe = (l: () => void) => {
	listeners.add(l);
	return () => listeners.delete(l);
};

/** Subscribes the component to the template list and loads the user's templates once. */
export function useVideoTemplates() {
	useEffect(() => {
		if (!loaded && !loading) void reloadVideoTemplates();
	}, []);
	return useSyncExternalStore(subscribe, () => snapshot, () => VIDEO_STYLE_TEMPLATES);
}

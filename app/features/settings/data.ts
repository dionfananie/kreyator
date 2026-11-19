// Catalog behind the Settings page. Every connector is served by the Kreyator
// runner on the user's computer: vendor CLI logins or keys stored by the runner.

import type { LlmId, StepKey } from "./model";

export type { StepKey } from "./model";

export interface Connector {
	method: "cli" | "key";
	/** How the runner reaches it, shown in the UI. */
	via: string;
	/** Where the user gets a key, for key connectors. */
	keyUrl?: string;
}

export interface Llm extends Connector {
	id: LlmId;
	name: string;
	vendor: string;
	initials: string;
	color: string;
	models: string[];
}

export const LLMS: Llm[] = [
	{
		id: "claude",
		name: "Claude",
		vendor: "Anthropic",
		initials: "Cl",
		color: "#D97757",
		models: ["Opus", "Sonnet", "Haiku"],
		method: "cli",
		via: "claude CLI",
	},
	{
		id: "chatgpt",
		name: "ChatGPT",
		vendor: "OpenAI",
		initials: "GP",
		color: "#10A37F",
		models: ["GPT terbaru", "GPT mini"],
		method: "cli",
		via: "codex CLI",
	},
	{
		id: "deepseek",
		name: "DeepSeek",
		vendor: "DeepSeek",
		initials: "DS",
		color: "#4D6BFE",
		models: ["Chat", "Reasoner"],
		method: "key",
		via: "kunci DeepSeek di runner",
		keyUrl: "https://platform.deepseek.com/api_keys",
	},
	{
		id: "glm",
		name: "GLM",
		vendor: "Z.ai",
		initials: "GL",
		color: "#2A3A78",
		models: ["GLM terbaru", "GLM Air"],
		method: "key",
		via: "kunci Z.ai di runner",
		keyUrl: "https://z.ai/manage-apikey/apikey-list",
	},
	{
		id: "gemini",
		name: "Gemini",
		vendor: "Google",
		initials: "Ge",
		color: "#4F8DFD",
		models: ["Pro", "Flash"],
		method: "cli",
		via: "gemini CLI",
	},
];

export const ELEVENLABS: Connector & { id: "elevenlabs"; name: string } = {
	id: "elevenlabs",
	name: "ElevenLabs",
	method: "key",
	via: "kunci ElevenLabs di runner",
	keyUrl: "https://elevenlabs.io/app/settings/api-keys",
};

export const CONNECTOR_INFO: Record<string, Connector & { name: string }> = {
	...Object.fromEntries(LLMS.map((l) => [l.id, l])),
	elevenlabs: ELEVENLABS,
	tebar: {
		name: "Tebar",
		method: "key",
		via: "kunci API Tebar di runner",
		keyUrl: "https://docs.tebar.app/api",
	},
};

/** Command the user runs in the kreyator folder to connect a provider. */
export const connectCommand = (id: string) => `npm run runner -- connect ${id}`;

export const STEPS: [StepKey, string][] = [
	["ide", "Ide"],
	["naskah", "Naskah & storyboard"],
	["visual", "Gaya visual"],
	["vo", "Voice over"],
	["share", "Bagikan"],
];

export const STEP_NAME = Object.fromEntries(STEPS) as Record<StepKey, string>;

export interface Platform {
	id: string;
	name: string;
	short: string;
	initials: string;
	color: string;
}

export const PLATFORMS: Platform[] = [
	{
		id: "tiktok",
		name: "TikTok",
		short: "TikTok",
		initials: "TT",
		color: "#2B2B31",
	},
	{
		id: "ig",
		name: "Instagram Reels",
		short: "Instagram",
		initials: "IG",
		color: "#DD2A7B",
	},
	{
		id: "yt",
		name: "YouTube Shorts",
		short: "YouTube",
		initials: "YT",
		color: "#E62117",
	},
	{
		id: "fb",
		name: "Facebook Reels",
		short: "Facebook",
		initials: "FB",
		color: "#1877F2",
	},
	{ id: "x", name: "X", short: "X", initials: "X", color: "#2B2B31" },
	{
		id: "threads",
		name: "Threads",
		short: "Threads",
		initials: "@",
		color: "#2B2B31",
	},
];

export interface Service {
	id: string;
	name: string;
	initials: string;
	color: string;
	url?: string;
}

export const SERVICES: Service[] = [
	{
		id: "tebar",
		name: "Tebar",
		initials: "Te",
		color: "#2f80ed",
		url: "https://tebar.app/",
	},
];

export interface ScriptFormat {
	id: string;
	big: string;
	unit: string;
	name: string;
}

export const FORMATS: ScriptFormat[] = [
	{ id: "30", big: "30", unit: "detik", name: "Hook, isi, ajakan" },
	{ id: "60", big: "60", unit: "detik", name: "Cerita 3 babak" },
	{ id: "15", big: "15", unit: "detik", name: "Teaser / hook cepat" },
	{ id: "list", big: "5", unit: "poin", name: "Listicle ±45 detik" },
	{ id: "90", big: "90", unit: "detik", name: "Mini dokumenter" },
];

export const NOTIF_EVENTS = [
	{
		id: "done",
		label: "Video selesai dibuat",
		desc: "Saat render MP4 selesai",
	},
	{
		id: "fail",
		label: "Pembuatan video gagal",
		desc: "Termasuk gagal di salah satu langkah",
	},
	{
		id: "post",
		label: "Posting gagal",
		desc: "Per platform, misalnya token kedaluwarsa",
	},
	{
		id: "token",
		label: "Koneksi akun akan kedaluwarsa",
		desc: "24 jam sebelum jadwal posting",
	},
	{
		id: "weekly",
		label: "Ringkasan mingguan",
		desc: "Proyek dan jadwal minggu depan",
	},
] as const;

export type NotifId = (typeof NOTIF_EVENTS)[number]["id"];

export { TIMEZONES } from "./model";

export const sleep = (ms: number) =>
	new Promise<void>((r) => setTimeout(r, ms));

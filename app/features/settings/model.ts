// Settings shape shared by the browser and the Worker. No runtime imports here.

export type StepKey = "ide" | "naskah" | "visual" | "vo" | "share";
export const STEP_KEYS: StepKey[] = ["ide", "naskah", "visual", "vo", "share"];

export const LLM_IDS = ["claude", "chatgpt", "deepseek", "glm", "gemini"] as const;
export type LlmId = (typeof LLM_IDS)[number];

export interface LlmPrefs {
	/** Preferred default LLM; falls back to the first connected one. */
	default: LlmId | null;
	/** LLM per dashboard step; null means "use the default". */
	steps: Record<StepKey, LlmId | null>;
	/** Chosen model label per LLM. */
	models: Partial<Record<LlmId, string>>;
}

export interface ProjectDefaults {
	fmt: string;
	tpl: string;
	plats: string[];
	time: string;
	autoCaption: boolean;
	confirmPost: boolean;
	voStyleId: string | null;
}

export interface UserSettings {
	timezone: string;
	lang: "id" | "en";
	llm: LlmPrefs;
	defaults: ProjectDefaults;
	revision: number;
}

export const TIMEZONES = [
	{ id: "Asia/Jakarta", short: "WIB", label: "WIB (GMT+7)" },
	{ id: "Asia/Makassar", short: "WITA", label: "WITA (GMT+8)" },
	{ id: "Asia/Jayapura", short: "WIT", label: "WIT (GMT+9)" },
] as const;

export const tzShort = (id: string) =>
	TIMEZONES.find((t) => t.id === id)?.short ?? id;

export const DEFAULT_LLM_PREFS: LlmPrefs = {
	default: null,
	steps: { ide: null, naskah: null, visual: null, vo: null, share: null },
	models: {},
};

export const DEFAULT_PROJECT_DEFAULTS: ProjectDefaults = {
	fmt: "60",
	tpl: "fast-drop",
	plats: [],
	time: "19:00",
	autoCaption: true,
	confirmPost: true,
	voStyleId: null,
};

export interface SettingsPatch {
	expectedRevision: number;
	timezone?: string;
	lang?: "id" | "en";
	llm?: LlmPrefs;
	defaults?: ProjectDefaults;
}

// ---- connectors (API view) ----

export type ConnectorStateView =
	| "connected"
	| "not_installed"
	| "signed_out"
	| "error"
	| "unknown";

export interface ConnectorView {
	provider: string;
	state: ConnectorStateView;
	method: "cli" | "key";
	detail: string | null;
	checkedAt: number | null;
}

export interface RunnerView {
	id: string;
	name: string;
	platform: string;
	version: string | null;
	lastSeenAt: number | null;
	online: boolean;
}

export interface ConnectorsResponse {
	runners: RunnerView[];
	connectors: ConnectorView[];
}

export interface JobView {
	id: string;
	kind: string;
	state: "queued" | "running" | "succeeded" | "failed" | "cancelled";
	provider: string | null;
	result: { message?: string; reply?: string } | null;
	errorCode: string | null;
	errorMessage: string | null;
	runnerOnline: boolean;
}

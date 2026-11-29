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
	/** Automation: a new script continues to the storyboard without waiting for the user. */
	autoApproveScript: boolean;
	/**
	 * Automation: when confirmPost is off, a rendered video is published through
	 * Tebar to these accounts. TikTok privacy and YouTube made-for-kids are the
	 * user's own answers; without them auto publish stays off for that platform.
	 */
	publishAccounts: string[];
	tiktokPrivacy: string | null;
	youtubeMadeForKids: boolean | null;
	/** "now" right after render, or "time" at the default posting time. */
	publishWhen: "now" | "time";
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
	tpl: "biografi-explainer",
	plats: [],
	time: "19:00",
	autoCaption: true,
	confirmPost: true,
	voStyleId: null,
	autoApproveScript: false,
	publishAccounts: [],
	tiktokPrivacy: null,
	youtubeMadeForKids: null,
	publishWhen: "now",
};

export interface SettingsPatch {
	expectedRevision: number;
	timezone?: string;
	lang?: "id" | "en";
	llm?: LlmPrefs;
	defaults?: ProjectDefaults;
}

// ---- connectors (API view) ----

export type ConnectorStateView = "connected" | "signed_out" | "error" | "unknown";

export interface ConnectorView {
	provider: string;
	state: ConnectorStateView;
	/** product: Kreyator's key, Connect only switches it on. user_key: the user's own key. */
	method: "product" | "user_key";
	/** False when the server has no key for this connector yet. */
	available: boolean;
	/** user_key connectors: linked through an OAuth sign-in or a pasted API key. */
	linkedVia?: "oauth" | "key" | null;
	detail: string | null;
	checkedAt: number | null;
}

export interface ConnectorsResponse {
	connectors: ConnectorView[];
}

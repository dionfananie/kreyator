import {
	DEFAULT_LLM_PREFS,
	DEFAULT_PROJECT_DEFAULTS,
	LLM_IDS,
	STEP_KEYS,
	TIMEZONES,
	type LlmId,
	type LlmPrefs,
	type ProjectDefaults,
	type SettingsPatch,
	type UserSettings,
} from "../../app/features/settings/model";
import { ApiError } from "../http";

interface Row {
	timezone: string;
	lang: string;
	llm_prefs: string;
	project_defaults: string;
	revision: number;
}

const parse = <T>(raw: string, fallback: T): T => {
	try {
		const v = JSON.parse(raw);
		return v && typeof v === "object" ? { ...fallback, ...v } : fallback;
	} catch {
		return fallback;
	}
};

export async function getSettings(
	db: D1Database,
	userId: string,
): Promise<UserSettings> {
	let row = await db
		.prepare(
			"select timezone, lang, llm_prefs, project_defaults, revision from user_settings where user_id = ?",
		)
		.bind(userId)
		.first<Row>();
	if (!row) {
		await db
			.prepare(
				"insert or ignore into user_settings (user_id, updated_at) values (?, ?)",
			)
			.bind(userId, Date.now())
			.run();
		row = {
			timezone: "Asia/Jakarta",
			lang: "id",
			llm_prefs: "{}",
			project_defaults: "{}",
			revision: 1,
		};
	}
	const llm = parse<LlmPrefs>(row.llm_prefs, DEFAULT_LLM_PREFS);
	return {
		timezone: row.timezone,
		lang: row.lang === "en" ? "en" : "id",
		llm: { ...llm, steps: { ...DEFAULT_LLM_PREFS.steps, ...llm.steps } },
		// Merge over the defaults so settings saved before a field existed still have it.
		defaults: {
			...DEFAULT_PROJECT_DEFAULTS,
			...parse<ProjectDefaults>(row.project_defaults, DEFAULT_PROJECT_DEFAULTS),
		},
		revision: row.revision,
	};
}

// ---- validation ----

const isLlm = (v: unknown): v is LlmId =>
	typeof v === "string" && (LLM_IDS as readonly string[]).includes(v);

function validLlm(v: unknown, errors: Record<string, string>): LlmPrefs | null {
	if (!v || typeof v !== "object") {
		errors.llm = "Format pengaturan LLM tidak valid.";
		return null;
	}
	const o = v as Record<string, unknown>;
	const out: LlmPrefs = {
		default: null,
		steps: { ...DEFAULT_LLM_PREFS.steps },
		models: {},
	};
	if (o.default !== null && o.default !== undefined) {
		if (!isLlm(o.default)) errors["llm.default"] = "LLM default tidak dikenal.";
		else out.default = o.default;
	}
	const steps = (o.steps ?? {}) as Record<string, unknown>;
	for (const k of STEP_KEYS) {
		const s = steps[k];
		if (s === null || s === undefined) continue;
		if (!isLlm(s)) errors[`llm.steps.${k}`] = "LLM tidak dikenal.";
		else out.steps[k] = s;
	}
	const models = (o.models ?? {}) as Record<string, unknown>;
	for (const [k, m] of Object.entries(models)) {
		if (!isLlm(k) || typeof m !== "string" || m.length > 60) {
			errors[`llm.models.${k}`] = "Model tidak valid.";
			continue;
		}
		out.models[k] = m;
	}
	return out;
}

function validDefaults(
	v: unknown,
	errors: Record<string, string>,
): ProjectDefaults | null {
	if (!v || typeof v !== "object") {
		errors.defaults = "Format default proyek tidak valid.";
		return null;
	}
	const o = v as Record<string, unknown>;
	const str = (k: string, max = 40) => {
		const x = o[k];
		if (typeof x !== "string" || !x || x.length > max) {
			errors[`defaults.${k}`] = "Isian tidak valid.";
			return "";
		}
		return x;
	};
	const time = str("time", 5);
	if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
		errors["defaults.time"] = "Jam harus berformat HH:MM.";
	const plats = Array.isArray(o.plats)
		? o.plats.filter((p): p is string => typeof p === "string").slice(0, 10)
		: [];
	const voStyleId =
		typeof o.voStyleId === "string" && o.voStyleId.length <= 60
			? o.voStyleId
			: null;
	const publishAccounts = Array.isArray(o.publishAccounts)
		? o.publishAccounts.filter((a): a is string => typeof a === "string" && a.length <= 80).slice(0, 20)
		: [];
	const tiktokPrivacy =
		typeof o.tiktokPrivacy === "string" && /^[A-Z_]{3,40}$/.test(o.tiktokPrivacy) ? o.tiktokPrivacy : null;
	const youtubeMadeForKids = typeof o.youtubeMadeForKids === "boolean" ? o.youtubeMadeForKids : null;
	return {
		fmt: str("fmt"),
		tpl: str("tpl", 60),
		plats,
		time,
		autoCaption: o.autoCaption === true,
		confirmPost: o.confirmPost !== false,
		voStyleId,
		autoApproveScript: o.autoApproveScript === true,
		publishAccounts,
		tiktokPrivacy,
		youtubeMadeForKids,
		publishWhen: o.publishWhen === "time" ? "time" : "now",
	};
}

export function validatePatch(body: Record<string, unknown>): SettingsPatch {
	const errors: Record<string, string> = {};
	const rev = body.expectedRevision;
	if (typeof rev !== "number" || !Number.isInteger(rev) || rev < 1)
		errors.expectedRevision = "expectedRevision wajib diisi.";
	const patch: SettingsPatch = { expectedRevision: rev as number };

	if (body.timezone !== undefined) {
		if (!TIMEZONES.some((t) => t.id === body.timezone))
			errors.timezone = "Zona waktu tidak dikenal.";
		else patch.timezone = body.timezone as string;
	}
	if (body.lang !== undefined) {
		if (body.lang !== "id" && body.lang !== "en")
			errors.lang = "Bahasa tidak dikenal.";
		else patch.lang = body.lang;
	}
	if (body.llm !== undefined) patch.llm = validLlm(body.llm, errors) ?? undefined;
	if (body.defaults !== undefined)
		patch.defaults = validDefaults(body.defaults, errors) ?? undefined;

	if (Object.keys(errors).length)
		throw new ApiError(
			422,
			"VALIDATION_FAILED",
			"Periksa lagi isian yang ditandai.",
			false,
			errors,
		);
	return patch;
}

/** Applies a validated patch only if the stored revision matches. */
export async function updateSettings(
	db: D1Database,
	userId: string,
	patch: SettingsPatch,
): Promise<UserSettings> {
	const current = await getSettings(db, userId);
	if (current.revision !== patch.expectedRevision)
		throw new ApiError(
			409,
			"REVISION_CONFLICT",
			"Settings berubah di tempat lain. Muat ulang lalu simpan lagi.",
		);
	const next = {
		timezone: patch.timezone ?? current.timezone,
		lang: patch.lang ?? current.lang,
		llm: patch.llm ?? current.llm,
		defaults: patch.defaults ?? current.defaults,
	};
	const res = await db
		.prepare(
			`update user_settings
			 set timezone = ?, lang = ?, llm_prefs = ?, project_defaults = ?,
			     revision = revision + 1, updated_at = ?
			 where user_id = ? and revision = ?`,
		)
		.bind(
			next.timezone,
			next.lang,
			JSON.stringify(next.llm),
			JSON.stringify(next.defaults),
			Date.now(),
			userId,
			patch.expectedRevision,
		)
		.run();
	if (!res.meta.changes)
		throw new ApiError(
			409,
			"REVISION_CONFLICT",
			"Settings berubah di tempat lain. Muat ulang lalu simpan lagi.",
		);
	return { ...next, revision: current.revision + 1 };
}

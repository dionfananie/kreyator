import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useRef,
	useState,
} from "react";

import { authClient } from "../../shared/auth-client";
import { ApiRequestError, api } from "../../shared/api";
import { LLMS, STEP_NAME } from "./data";
import {
	type ConnectorView,
	type ConnectorsResponse,
	type LlmId,
	type LlmPrefs,
	type ProjectDefaults,
	type SettingsPatch,
	type StepKey,
	type UserSettings,
	tzShort,
} from "./model";

// Settings backed by /api/v1. Connectors run on the server; the browser never
// reads a provider key back (it only sends the user's own Tebar key once).

export type Modal =
	| { kind: "connect"; id: string }
	| { kind: "delete-account" }
	| null;

export type ToastTone = "ok" | "err" | "warn";

export type Tab = "llm" | "connector" | "channel" | "templates" | "defaults" | "notif" | "account" | "usage";

export interface Viewer {
	id: string;
	name: string;
	email: string;
	image: string | null;
}

export interface Account {
	name: string;
	email: string;
	lang: "id" | "en";
	tz: string;
}

type DefaultsForm = Omit<ProjectDefaults, "voStyleId">;

export function useSettingsState(
	viewer: Viewer,
	initial: UserSettings,
	onDefaultsSaved?: (d: ProjectDefaults) => void,
) {
	const [tab, setTab] = useState<Tab>("llm");
	const [settings, setSettings] = useState(initial);
	const [connectors, setConnectors] = useState<ConnectorsResponse | null>(null);
	const [connectorsError, setConnectorsError] = useState<string | null>(null);
	const [busy, setBusy] = useState<Record<string, boolean>>({});

	const { voStyleId, ...initialDefs } = initial.defaults;
	const [defs, setDefs] = useState<DefaultsForm>(initialDefs);
	const [defVoice, setDefVoice] = useState<string | null>(voStyleId);
	const [acct, setAcct] = useState<Account>({
		name: viewer.name,
		email: viewer.email,
		lang: initial.lang,
		tz: initial.timezone,
	});
	const [acctErr, setAcctErr] = useState<Record<string, string>>({});
	const savedName = useRef(viewer.name);
	const [saving, setSaving] = useState<string | null>(null);

	const [modal, setModal] = useState<Modal>(null);
	const [toast, setToast] = useState<{ id: number; msg: string; tone: ToastTone } | null>(null);
	const toastSeq = useRef(0);
	const settingsRef = useRef(settings);
	settingsRef.current = settings;

	const say = useCallback((msg: string, tone: ToastTone = "ok") => {
		const id = ++toastSeq.current;
		setToast({ id, msg, tone });
		setTimeout(() => setToast((t) => (t && t.id === id ? null : t)), 4000);
	}, []);

	const setBusyKey = (k: string, v: boolean) =>
		setBusy((b) => {
			const n = { ...b };
			if (v) n[k] = true;
			else delete n[k];
			return n;
		});

	// ---- connectors ----

	const refreshConnectors = useCallback(async () => {
		try {
			setConnectors(await api<ConnectorsResponse>("/api/v1/connectors"));
			setConnectorsError(null);
		} catch (err) {
			setConnectorsError(
				err instanceof Error ? err.message : "Status connector gagal dimuat.",
			);
		}
	}, []);

	const status = (id: string): ConnectorView | undefined =>
		connectors?.connectors.find((c) => c.provider === id);
	const isConnected = (id: string) => status(id)?.state === "connected";

	// ---- settings writes ----

	/** PATCH with the current revision; reloads on a conflict. */
	const patch = async (body: Omit<SettingsPatch, "expectedRevision">) => {
		try {
			const res = await api<{ settings: UserSettings }>("/api/v1/settings", {
				method: "PATCH",
				body: { ...body, expectedRevision: settingsRef.current.revision },
			});
			setSettings(res.settings);
			settingsRef.current = res.settings;
			return res.settings;
		} catch (err) {
			if (err instanceof ApiRequestError && err.code === "REVISION_CONFLICT") {
				const fresh = await api<{ settings: UserSettings }>("/api/v1/settings");
				setSettings(fresh.settings);
				settingsRef.current = fresh.settings;
				say("Settings berubah di tab lain dan sudah dimuat ulang. Simpan lagi.", "warn");
			} else if (err instanceof ApiRequestError && err.fieldErrors) {
				say(err.message, "err");
			} else {
				say(err instanceof Error ? err.message : "Gagal menyimpan.", "err");
			}
			throw err;
		}
	};

	// ---- LLM helpers ----

	const llm = settings.llm;
	const conn: Partial<Record<LlmId, { model: string }>> = {};
	for (const l of LLMS) {
		if (isConnected(l.id)) conn[l.id] = { model: llm.models[l.id] ?? l.models[0] };
	}
	const effDef: LlmId | null =
		llm.default && conn[llm.default]
			? llm.default
			: (LLMS.find((l) => conn[l.id])?.id ?? null);
	const effLlm = (k: StepKey) => {
		const v = llm.steps[k];
		return v && conn[v] ? v : effDef;
	};
	const hasLlm = effDef !== null;
	const llmById = (id: string | null) => LLMS.find((l) => l.id === id);

	const saveLlm = (next: LlmPrefs, msg: string) =>
		patch({ llm: next }).then(
			() => say(msg),
			() => undefined,
		);

	const setModel = (id: LlmId, model: string) =>
		saveLlm(
			{ ...llm, models: { ...llm.models, [id]: model } },
			`${llmById(id)!.name} memakai model ${model}`,
		);

	const makeDefault = (id: LlmId) =>
		saveLlm({ ...llm, default: id }, `${llmById(id)!.name} jadi LLM default`);

	// ---- connectors (server side) ----

	const name = (id: string) => llmById(id)?.name ?? (id === "elevenlabs" ? "ElevenLabs" : id === "tebar" ? "Tebar" : id);

	/** Runs one connector call with a busy flag, then reloads the status list. */
	const withBusy = async <T,>(key: string, fn: () => Promise<T>): Promise<T> => {
		setBusyKey(key, true);
		try {
			return await fn();
		} finally {
			setBusyKey(key, false);
			void refreshConnectors();
		}
	};

	/** Switch a product connector on, or save the user's own key (Tebar). */
	const connect = async (id: string, key?: string) => {
		try {
			await withBusy(`on:${id}`, () =>
				api(`/api/v1/connectors/${id}/connect`, { method: "POST", body: key ? { key } : {} }),
			);
			setModal(null);
			say(`${name(id)} terhubung`);
			return true;
		} catch (err) {
			say(err instanceof Error ? err.message : `${name(id)} gagal dihubungkan.`, "err");
			return false;
		}
	};

	const testConnection = async (id: string) => {
		try {
			const res = await withBusy(`test:${id}`, () =>
				api<{ message: string }>(`/api/v1/connectors/${id}/test`, { method: "POST" }),
			);
			say(`Koneksi ${name(id)} berhasil. ${res.message}`.trim());
		} catch (err) {
			say(err instanceof Error ? err.message : `Uji koneksi ${name(id)} gagal.`, "err");
		}
	};

	const disconnect = async (id: string) => {
		try {
			await withBusy(`off:${id}`, () =>
				api(`/api/v1/connectors/${id}/disconnect`, { method: "POST" }),
			);
			const l = llmById(id);
			if (l) {
				const rest = LLMS.filter((x) => x.id !== id && conn[x.id]);
				const nextDef = effDef && effDef !== id ? effDef : (rest[0]?.id ?? null);
				const steps = { ...llm.steps };
				(Object.keys(steps) as StepKey[]).forEach((k) => {
					if (steps[k] === id) steps[k] = null;
				});
				if (llm.default === id || Object.values(llm.steps).includes(l.id))
					await patch({ llm: { ...llm, default: nextDef, steps } }).catch(() => undefined);
			}
			say(`${name(id)} diputus dari Kreyator`);
		} catch (err) {
			say(err instanceof Error ? err.message : "Gagal memutus.", "err");
		}
	};

	// ---- defaults and account ----

	const saveDefaults = async () => {
		setSaving("defaults");
		try {
			const next = { ...defs, voStyleId: defVoice };
			await patch({ defaults: next });
			onDefaultsSaved?.(next);
			say("Default proyek disimpan");
		} catch {
			// toast already shown
		} finally {
			setSaving(null);
		}
	};

	const saveAccount = async () => {
		const e: Record<string, string> = {};
		if (!acct.name.trim()) e.name = "Nama tidak boleh kosong.";
		else if (acct.name.trim().length > 80) e.name = "Nama maksimal 80 karakter.";
		setAcctErr(e);
		if (Object.keys(e).length) {
			say("Periksa lagi isian yang ditandai", "err");
			return;
		}
		setSaving("account");
		try {
			if (acct.name.trim() !== savedName.current) {
				const { error } = await authClient.updateUser({ name: acct.name.trim() });
				if (error) throw new Error(error.message ?? "Nama gagal disimpan.");
				savedName.current = acct.name.trim();
			}
			await patch({ lang: acct.lang, timezone: acct.tz });
			say("Profil disimpan");
		} catch (err) {
			if (!(err instanceof ApiRequestError))
				say(err instanceof Error ? err.message : "Gagal menyimpan.", "err");
		} finally {
			setSaving(null);
		}
	};

	const signOutEverywhere = async () => {
		setBusyKey("signout", true);
		await authClient.revokeSessions();
		await authClient.signOut();
		window.location.assign("/login");
	};

	const deleteAccount = async () => {
		const { error } = await authClient.deleteUser({ callbackURL: "/login" });
		if (error) {
			say(
				error.code === "SESSION_EXPIRED"
					? "Demi keamanan, keluar lalu masuk lagi sebelum menghapus akun."
					: (error.message ?? "Akun gagal dihapus."),
				"err",
			);
			setModal(null);
			return;
		}
		window.location.assign("/login");
	};

	return {
		viewer,
		tab,
		setTab,
		settings,
		connectors,
		connectorsError,
		refreshConnectors,
		status,
		isConnected,
		busy,
		conn,
		def: effDef,
		llm: llm.steps,
		hasLlm,
		effLlm,
		llmById,
		stepName: STEP_NAME,
		setModel,
		makeDefault,
		connect,
		testConnection,
		disconnect,
		eleven: isConnected("elevenlabs"),
		accounts: {} as Record<string, boolean>,
		defs,
		setDefs,
		defVoice,
		setDefVoice,
		acct: { ...acct, tzShort: tzShort(acct.tz) },
		setAcct,
		acctErr,
		setAcctErr,
		saving,
		saveDefaults,
		saveAccount,
		signOutEverywhere,
		deleteAccount,
		modal,
		openModal: setModal,
		closeModal: () => setModal(null),
		toast,
		say,
	};
}

export type SettingsState = ReturnType<typeof useSettingsState>;

export const SettingsContext = createContext<SettingsState | null>(null);

export function useSettings() {
	const ctx = useContext(SettingsContext);
	if (!ctx) throw new Error("useSettings must be used inside the studio layout");
	return ctx;
}

/** Loads connector status when Settings opens and when the tab regains focus. */
export function useConnectorsLoad() {
	const { refreshConnectors } = useSettings();
	useEffect(() => {
		void refreshConnectors();
		const onShow = () => {
			if (document.visibilityState === "visible") void refreshConnectors();
		};
		document.addEventListener("visibilitychange", onShow);
		return () => document.removeEventListener("visibilitychange", onShow);
	}, [refreshConnectors]);
}

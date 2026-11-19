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
import { LLMS, STEP_NAME, sleep } from "./data";
import {
	type ConnectorView,
	type ConnectorsResponse,
	type JobView,
	type LlmId,
	type LlmPrefs,
	type ProjectDefaults,
	type SettingsPatch,
	type StepKey,
	type UserSettings,
	tzShort,
} from "./model";

// Settings backed by /api/v1. Connector state comes from the Kreyator runner;
// the browser never holds a provider key or token.

export type Modal =
	| { kind: "connect"; id: string }
	| { kind: "pair"; code: string; url: string; expiresAt: number }
	| { kind: "revoke-runner"; id: string; name: string }
	| { kind: "delete-account" }
	| null;

export type ToastTone = "ok" | "err" | "warn";

export type Tab = "llm" | "connector" | "defaults" | "notif" | "account" | "usage";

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

const JOB_POLL_MS = 1_500;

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
	const runners = connectors?.runners ?? [];
	const runnerOnline = runners.some((r) => r.online);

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

	// ---- jobs (run by the runner) ----

	const runJob = async (key: string, provider: string, op: "test" | "disconnect") => {
		setBusyKey(key, true);
		try {
			const { jobId } = await api<{ jobId: string }>(
				`/api/v1/connectors/${provider}/${op}`,
				{ method: "POST" },
			);
			let warned = false;
			for (;;) {
				await sleep(JOB_POLL_MS);
				const { job } = await api<{ job: JobView }>(`/api/v1/jobs/${jobId}`);
				if (job.state === "succeeded" || job.state === "failed" || job.state === "cancelled")
					return job;
				if (job.state === "queued" && !job.runnerOnline && !warned) {
					warned = true;
					say("Runner sedang offline. Tugas menunggu sampai runner dijalankan.", "warn");
				}
			}
		} finally {
			setBusyKey(key, false);
			void refreshConnectors();
		}
	};

	const name = (id: string) => llmById(id)?.name ?? (id === "elevenlabs" ? "ElevenLabs" : id === "tebar" ? "Tebar" : id);

	const testConnection = async (id: string) => {
		try {
			const job = await runJob(`test:${id}`, id, "test");
			if (job.state === "succeeded")
				say(`Koneksi ${name(id)} berhasil. ${job.result?.message ?? ""}`.trim());
			else say(job.errorMessage ?? `Uji koneksi ${name(id)} gagal.`, "err");
		} catch (err) {
			say(err instanceof Error ? err.message : "Uji koneksi gagal.", "err");
		}
	};

	const disconnect = async (id: string) => {
		try {
			const job = await runJob(`off:${id}`, id, "disconnect");
			if (job.state !== "succeeded") {
				say(job.errorMessage ?? `${name(id)} gagal diputus.`, "err");
				return;
			}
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

	// ---- runner pairing ----

	const pairRunner = async () => {
		setBusyKey("pair", true);
		try {
			const p = await api<{ code: string; url: string; expiresAt: number }>(
				"/api/v1/runner-pairings",
				{ method: "POST" },
			);
			setModal({ kind: "pair", ...p });
		} catch (err) {
			say(err instanceof Error ? err.message : "Kode pairing gagal dibuat.", "err");
		} finally {
			setBusyKey("pair", false);
		}
	};

	const revokeRunner = async (id: string) => {
		try {
			await api(`/api/v1/runners/${id}`, { method: "DELETE" });
			setModal(null);
			say("Runner dicabut. Komputer itu tidak bisa lagi menjalankan tugas.");
			await refreshConnectors();
		} catch (err) {
			say(err instanceof Error ? err.message : "Gagal mencabut runner.", "err");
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
		runners,
		runnerOnline,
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
		testConnection,
		disconnect,
		pairRunner,
		revokeRunner,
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

/** Polls connector status while mounted (Settings page and connect dialogs). */
export function useConnectorPolling(intervalMs = 4_000) {
	const { refreshConnectors } = useSettings();
	useEffect(() => {
		void refreshConnectors();
		const t = setInterval(() => {
			if (document.visibilityState === "visible") void refreshConnectors();
		}, intervalMs);
		return () => clearInterval(t);
	}, [refreshConnectors, intervalMs]);
}

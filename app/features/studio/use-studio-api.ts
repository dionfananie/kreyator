import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { studioFeed } from "../../../server/repositories/content";
import type { PublishRequest } from "./components/PublishDialog";
import { ApiRequestError, api } from "../../shared/api";
import {
	CONTEXT_INSTRUCTION_PRESETS,
	TRENDING_BEATS,
	VO_STYLE_TEMPLATES,
	createDefaultPublishSettings,
} from "./presets";
import type {
	ElevenLabsVoice,
	ContentGoal,
	ContentItem,
	ContentItemStatus,
	GeneratedIdea,
	PlatformTarget,
	PublishKit,
	PublishSettings,
	SceneClip,
	StylePreviewRequest,
} from "./types";
import { allVideoTemplates, useVideoTemplates } from "./video-templates";

// Studio state backed by /api/v1. The server owns stages and AI work; this hook
// maps its items onto the ContentItem shape the screens already use, and saves
// per-item choices (styles, VO, publish options) into the item's meta.

export type StudioFeed = Awaited<ReturnType<typeof studioFeed>>;
type FeedItem = StudioFeed["items"][number];
type Meta = Record<string, unknown>;

export type NoticeTone = "ok" | "err" | "warn";

const POLL_ACTIVE_MS = 2_000;
const MAX_IDEAS = 50;

const str = (v: unknown, fallback = "") => (typeof v === "string" ? v : fallback);
const num = (v: unknown, fallback: number) =>
	typeof v === "number" && Number.isFinite(v) ? v : fallback;
const isActive = (i: FeedItem) => i.job?.status === "queued" || i.job?.status === "running";
/** Sent to Tebar but not finished on every account yet. */
const isPosting = (i: FeedItem) =>
	i.publication?.status === "queued" ||
	i.publication?.status === "uploading" ||
	i.publication?.status === "publishing";

/** Job kinds the server runs one at a time per workspace. */
const SERIAL_KINDS = ["script", "storyboard", "voice", "render"];

const STEP_TEXT: Record<string, string> = {
	script: "Menulis naskah",
	storyboard: "Menyusun storyboard",
	voice: "Membuat voice over",
	render: "Merender video",
};

/** Backend stage to the coarse status the screens show. */
function statusOf(stage: string): ContentItemStatus {
	if (stage === "failed" || stage === "revision_required") return "error";
	if (stage === "script_review" || stage === "script_approved" || stage === "storyboard_generating")
		return "script_review";
	if (stage === "completed") return "rendered";
	if (stage === "voice_ready" || stage === "rendering" || stage === "quality_check") return "voiceover_ready";
	if (stage === "asset_generating" || stage === "voice_generating") return "storyboard_ready";
	return "queued";
}

/** Stable across server and browser (UTC), so hydration matches. */
function defaultScheduleFor(createdAt: number) {
	return new Date(createdAt + 24 * 60 * 60 * 1000).toISOString().slice(0, 16);
}

function scenesFrom(item: FeedItem, styleId: string): SceneClip[] {
	const board = item.storyboard as {
		scenes?: { narration?: string; onScreenText?: string; visual?: string; seconds?: number }[];
	} | null;
	const scenes = board?.scenes ?? [];
	const tpl = allVideoTemplates().find((s) => s.id === styleId) ?? allVideoTemplates()[0];
	return scenes.map((s, i) => ({
		id: `${item.id}-scene-${i + 1}`,
		title: `${String(i + 1).padStart(2, "0")} · Scene`,
		visualPrompt: s.visual ?? "",
		narrationLine: s.narration ?? "",
		hookBadge: i === 0 ? "Hook" : i === scenes.length - 1 ? "CTA" : "",
		durationSec: num(s.seconds, 4),
		mediaType: "gradient",
		mediaUrl: "",
		assetCategory: "product",
		cameraMotion: tpl.defaultCameraMotion,
		colorGrade: tpl.defaultColorGrade,
		transitionOut: {
			type: i % 2 ? tpl.secondaryTransition : tpl.defaultTransition,
			durationSec: tpl.transitionDurationSec,
		},
		caption: {
			text: s.onScreenText ?? "",
			subtext: "",
			style: tpl.defaultCaptionStyle,
			position: tpl.defaultCaptionPosition,
			animation: tpl.defaultCaptionAnimation,
		},
		accentColor: "#FF2E54",
	}));
}

function toItem(item: FeedItem, defaultVo: string, queuePos?: number): ContentItem {
	const m = item.meta as Meta;
	const platform = (str(m.platform) || "both") as PlatformTarget;
	const styleId = str(m.styleId) || allVideoTemplates()[0].id;
	const voStyleId = str(m.voStyleId) || defaultVo;
	const vo = VO_STYLE_TEMPLATES.find((v) => v.id === voStyleId) ?? VO_STYLE_TEMPLATES[0];
	const scenes = scenesFrom(item, styleId);
	const keywords = Array.isArray(m.keywords) ? (m.keywords as unknown[]).map(String) : [];
	const script = item.script
		? {
				hook: str(item.script.hook),
				body: str(item.script.body),
				cta: str(item.script.cta),
				approved: item.script.status === "approved",
				version: num(item.script.version, 1),
			}
		: null;
	const active = isActive(item);
	const pub = item.publication;
	const failedTargets = pub?.targets.filter((t) => t.status === "failed") ?? [];
	let status = statusOf(item.stage);
	if (status === "rendered" && pub) {
		if (pub.status === "published" || pub.status === "partial") status = "published";
		else if (pub.status === "scheduled") status = "scheduled";
	}
	const publishError =
		pub?.status === "failed"
			? `Publish gagal: ${pub.errorMessage ?? failedTargets[0]?.errorMessage ?? "coba lagi"}`
			: pub?.status === "partial" && failedTargets.length
				? `Gagal di ${failedTargets.map((t) => t.name).join(", ")}: ${failedTargets[0].errorMessage ?? failedTargets[0].errorCode ?? "error"}`
				: undefined;
	return {
		id: item.id,
		title: item.title,
		hookLine: script?.hook || str(m.hook) || item.topic,
		angleRationale: item.topic,
		platform,
		goal: (str(m.goal) || "viral-reach") as ContentGoal,
		contextInstruction: str(m.contextInstruction),
		styleId,
		voStyleId: vo.id,
		beatId: str(m.beatId) || TRENDING_BEATS[0].id,
		targetDurationSec: num(m.durationSec, 30),
		status,
		approved: m.approved === true,
		errorMessage:
			item.stage === "failed"
				? (item.job?.errorMessage as string | null) || "Langkah terakhir gagal. Jalankan lagi untuk mencoba ulang."
				: item.stage === "revision_required"
					? "Hasil render tidak lolos pemeriksaan kualitas. Jalankan lagi untuk render ulang."
					: publishError,
		scenes,
		audioTrack: null,
		voiceover: null,
		voiceoverScript: scenes.length
			? scenes.map((s) => s.narrationLine).join(" ")
			: script
				? [script.hook, script.body, script.cta].filter(Boolean).join(" ")
				: "",
		voiceName: str(m.voiceName) || item.voice?.voiceName || "",
		elevenLabsVoiceId: str(m.elevenLabsVoiceId),
		voiceStylePrompt: vo.stylePrompt,
		publishKit: (m.publishKit as PublishKit | undefined) ?? {
			captionCopy: str(m.caption),
			hashtags: keywords.map((k) => `#${k.replace(/\s+/g, "")}`),
			pinnedComment: "",
			coverTitle: item.title.toUpperCase(),
			contextAlignmentNotes: [],
		},
		renderedMp4: item.video
			? {
					exportId: item.video.id,
					mp4Url: item.video.url,
					absoluteMp4Url: item.video.url,
					sizeBytes: item.video.sizeBytes,
					durationSec: item.video.durationSec,
					resolution: "1080p",
					createdAt: new Date(item.video.createdAt).toISOString(),
				}
			: null,
		script,
		scriptApproved: script?.approved ?? false,
		activeStep: active
			? item.job?.status === "queued"
				? `Menunggu giliran${queuePos ? ` (#${queuePos})` : ""}`
				: (STEP_TEXT[str(item.job?.kind)] ?? "Memproses")
			: isPosting(item)
				? "Memposting ke Tebar"
				: null,
		publication: pub ?? null,
		autoRun: m.autoRun === true,
		activeKind: active ? str(item.job?.kind) || null : null,
		voiceTakes: item.voices,
		selectedVoiceTakeId: item.voice?.id ?? null,
		videoVoiceTakeId: item.video?.voiceTakeId ?? null,
		coverTimeSec: typeof m.coverTimeSec === "number" ? m.coverTimeSec : null,
		automationNote: !active && typeof m.automationNote === "string" ? m.automationNote : null,
		publishSettings: pub?.status === "scheduled" && pub.scheduledAt
			? {
					...((m.publishSettings as PublishSettings | undefined) ??
						createDefaultPublishSettings(platform, defaultScheduleFor(item.createdAt))),
					publishMode: "schedule",
					scheduledAt: pub.scheduledAt,
				}
			: ((m.publishSettings as PublishSettings | undefined) ??
				createDefaultPublishSettings(platform, defaultScheduleFor(item.createdAt))),
	};
}

function toIdea(item: FeedItem, fallbackStyle: string): GeneratedIdea {
	const m = item.meta as Meta;
	const keywords = Array.isArray(m.keywords) ? (m.keywords as unknown[]).map(String) : [];
	return {
		id: item.id,
		title: item.title,
		hookLine: str(m.hook) || item.title,
		angleRationale: item.topic,
		recommendedStyleId: str(m.styleId) || fallbackStyle,
		recommendedBeatId: str(m.beatId) || TRENDING_BEATS[0].id,
		targetDurationSec: num(m.durationSec, 30),
		suggestedKeywords: keywords,
		captionPreview: str(m.caption),
	};
}

const message = (err: unknown, fallback: string) =>
	err instanceof ApiRequestError || err instanceof Error ? err.message : fallback;

export function useStudioApi(initial: StudioFeed) {
	const [feed, setFeed] = useState(initial);
	const videoTemplates = useVideoTemplates();
	const [notice, setNotice] = useState<{ id: number; msg: string; tone: NoticeTone } | null>(null);
	const noticeSeq = useRef(0);

	const [defaultVoStyleId, setDefaultVoStyleId] = useState(VO_STYLE_TEMPLATES[0].id);
	const [topic, setTopic] = useState("");
	const [platform, setPlatform] = useState<PlatformTarget>("both");
	const [goal, setGoal] = useState<ContentGoal>("viral-reach");
	const [contextInstruction, setContextInstruction] = useState(CONTEXT_INSTRUCTION_PRESETS[0].value);
	const [selectedStyleId, setSelectedStyleId] = useState(allVideoTemplates()[0].id);
	const [selectedVoStyleId, setSelectedVoStyleId] = useState(VO_STYLE_TEMPLATES[0].id);
	const [ideaBatchCount, setIdeaBatchCount] = useState(10);
	const [requestingIdeas, setRequestingIdeas] = useState(false);
	const [ideasError, setIdeasError] = useState<string | null>(null);
	const [previewRequest, setPreviewRequest] = useState<StylePreviewRequest | null>(null);
	const [starting, setStarting] = useState(false);
	// Voices: Indonesian voices of the user's ElevenLabs account. Empty when not connected.
	const [voices, setVoices] = useState<ElevenLabsVoice[]>([]);
	const [voicesFromAccount, setVoicesFromAccount] = useState(false);
	const loadVoices = useCallback(async () => {
		try {
			const res = await api<{ voices: ElevenLabsVoice[] }>("/api/v1/voices");
			setVoices(res.voices);
			setVoicesFromAccount(true);
		} catch {
			setVoices([]);
			setVoicesFromAccount(false);
		}
	}, []);
	useEffect(() => {
		void loadVoices();
	}, [loadVoices]);

	const [publishDialog, setPublishDialog] = useState<{
		ids: string[];
		mode: "now" | "schedule";
		scheduledAt?: string;
	} | null>(null);

	const say = useCallback((msg: string, tone: NoticeTone = "ok") => {
		const id = ++noticeSeq.current;
		setNotice({ id, msg, tone });
		setTimeout(() => setNotice((n) => (n && n.id === id ? null : n)), 5000);
	}, []);

	const refresh = useCallback(async () => {
		try {
			setFeed(await api<StudioFeed>("/api/v1/studio"));
		} catch (err) {
			say(message(err, "Data studio gagal dimuat."), "err");
		}
	}, [say]);

	// ---- derived views ----

	const batchGenerating =
		feed.batch?.jobStatus === "queued" || feed.batch?.jobStatus === "running";
	const anyActive = feed.items.some(isActive) || feed.items.some(isPosting) || batchGenerating;

	const items = useMemo(() => {
		// Position in the server queue: the running job is #1, queued ones follow by age.
		const queued = feed.items
			.filter((i) => i.job?.status === "queued" && SERIAL_KINDS.includes(str(i.job?.kind)))
			.sort((a, b) => Number(a.job?.createdAt ?? 0) - Number(b.job?.createdAt ?? 0));
		const running = feed.items.some(
			(i) => i.job?.status === "running" && SERIAL_KINDS.includes(str(i.job?.kind)),
		);
		const pos = new Map(queued.map((i, n) => [i.id, n + (running ? 2 : 1)]));
		return feed.items
			.filter((i) => i.stage !== "idea" || (i.meta as Meta).queued === true)
			.map((i) => toItem(i, defaultVoStyleId, pos.get(i.id)));
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [feed.items, defaultVoStyleId, videoTemplates]);

	const ideas = useMemo(
		() =>
			feed.batch
				? feed.items
						.filter(
							(i) =>
								i.batchId === feed.batch!.id &&
								i.stage === "idea" &&
								(i.meta as Meta).queued !== true,
						)
						.map((i) => toIdea(i, selectedStyleId))
				: [],
		[feed.items, feed.batch, selectedStyleId],
	);

	const isGeneratingIdeas = requestingIdeas || batchGenerating;
	const batchError = feed.batch?.jobStatus === "failed" ? feed.batch.error : null;

	// Poll while the server is working; also reload when the tab comes back.
	useEffect(() => {
		if (!anyActive && !isGeneratingIdeas) return;
		const t = setInterval(() => void refresh(), POLL_ACTIVE_MS);
		return () => clearInterval(t);
	}, [anyActive, isGeneratingIdeas, refresh]);

	// While Tebar is posting, ask it for per-account results; the feed alone only knows our side.
	const postingIds = feed.items
		.filter((i) => i.publication?.status === "publishing")
		.map((i) => i.publication!.id)
		.join(",");
	useEffect(() => {
		if (!postingIds) return;
		const t = setInterval(() => {
			void Promise.all(
				postingIds.split(",").map((id) =>
					api(`/api/v1/publications/${id}/refresh`, { method: "POST" }).catch(() => undefined),
				),
			).then(() => refresh());
		}, 5_000);
		return () => clearInterval(t);
	}, [postingIds, refresh]);

	useEffect(() => {
		const onShow = () => {
			if (document.visibilityState === "visible") void refresh();
		};
		document.addEventListener("visibilitychange", onShow);
		return () => document.removeEventListener("visibilitychange", onShow);
	}, [refresh]);

	// ---- meta writes (optimistic) ----

	const patchMeta = useCallback(
		async (id: string, patch: Meta) => {
			setFeed((f) => ({
				...f,
				items: f.items.map((i) => (i.id === id ? { ...i, meta: { ...(i.meta as Meta), ...patch } } : i)),
			}));
			try {
				await api(`/api/v1/contents/${id}/meta`, { method: "PATCH", body: patch });
			} catch (err) {
				say(message(err, "Perubahan gagal disimpan."), "err");
				void refresh();
			}
		},
		[refresh, say],
	);

	const itemById = useCallback((id: string) => items.find((i) => i.id === id), [items]);

	// ---- pipeline actions ----

	/**
	 * Starts items on the server. With auto, each item keeps going on its own
	 * (script, storyboard, voice over, render, publish) until it needs the user.
	 */
	const runMany = useCallback(
		async (ids: string[], body: { auto?: boolean; approve?: boolean } = { auto: true }) => {
			setStarting(true);
			let started = 0;
			const notes = new Set<string>();
			const errors: string[] = [];
			for (const id of ids) {
				try {
					const res = await api<{ started?: string; note?: string }>(`/api/v1/contents/${id}/advance`, {
						method: "POST",
						body,
					});
					if (res.started) started += 1;
					else if (res.note) notes.add(res.note);
				} catch (err) {
					errors.push(message(err, "Gagal memulai."));
				}
			}
			setStarting(false);
			await refresh();
			if (errors.length) say(errors[0], "err");
			else if (started) say(started > 1 ? `${started} item mulai diproses` : "Item mulai diproses");
			else if (notes.size) say([...notes].join(" "), "warn");
		},
		[refresh, say],
	);

	const startItemAutomation = useCallback((id: string) => void runMany([id]), [runMany]);
	const startBulkAutomation = useCallback((ids: string[]) => void runMany(ids), [runMany]);

	const stopItem = useCallback(
		async (id: string) => {
			try {
				await api(`/api/v1/contents/${id}/cancel`, { method: "POST" });
				say("Proses dihentikan. Jalankan lagi untuk melanjutkan.", "warn");
			} catch (err) {
				say(message(err, "Gagal menghentikan."), "err");
			}
			await refresh();
		},
		[refresh, say],
	);

	const stopAll = useCallback(async () => {
		for (const i of feed.items.filter(isActive)) await stopItem(i.id);
	}, [feed.items, stopItem]);

	/**
	 * Approves the waiting scripts. With `andContinue` the items then keep going
	 * on their own (storyboard, voice over, render, and publish when set up).
	 */
	const approveScripts = useCallback(
		async (ids: string[], andContinue = false) => {
			const waiting = ids.filter((id) => feed.items.find((i) => i.id === id)?.stage === "script_review");
			if (!waiting.length) {
				say("Tidak ada naskah yang menunggu persetujuan di pilihan ini.", "warn");
				return;
			}
			if (andContinue) {
				await runMany(waiting, { auto: true, approve: true });
				return;
			}
			setStarting(true);
			let failed = 0;
			for (const id of waiting) {
				try {
					await api(`/api/v1/contents/${id}/approve-script`, { method: "POST" });
					await api(`/api/v1/contents/${id}/meta`, { method: "PATCH", body: { approved: true } });
				} catch {
					failed += 1;
				}
			}
			setStarting(false);
			await refresh();
			const ok = waiting.length - failed;
			if (failed) say(`${failed} naskah gagal disetujui. Coba lagi.`, "err");
			else say(`${ok} naskah disetujui. Klik Start untuk melanjutkan.`);
		},
		[feed.items, refresh, runMany, say],
	);

	/** Writes a new script (optionally with the user's notes) for an item waiting in review. */
	const rewriteScript = useCallback(
		async (id: string, feedback?: string) => {
			try {
				await api(`/api/v1/contents/${id}/generate-script`, {
					method: "POST",
					body: feedback?.trim() ? { feedback: feedback.trim() } : {},
				});
				say("Naskah sedang ditulis ulang.");
			} catch (err) {
				say(message(err, "Naskah gagal ditulis ulang."), "err");
			}
			await refresh();
		},
		[refresh, say],
	);

	/** In script review, OK approves the script on the server. Elsewhere it is a publish approval flag. */
	const toggleApprove = useCallback(
		async (id: string) => {
			const raw = feed.items.find((i) => i.id === id);
			if (!raw) return;
			if (raw.stage === "script_review") {
				await approveScripts([id]);
				return;
			}
			if (raw.stage === "script_generating" || raw.stage === "idea" || raw.stage === "draft") {
				say("Belum ada naskah untuk disetujui. Jalankan dulu.", "warn");
				return;
			}
			void patchMeta(id, { approved: (raw.meta as Meta).approved !== true });
		},
		[approveScripts, feed.items, patchMeta, say],
	);

	const removeItem = useCallback(
		async (id: string) => {
			setFeed((f) => ({ ...f, items: f.items.filter((i) => i.id !== id) }));
			try {
				await api(`/api/v1/contents/${id}`, { method: "DELETE" });
			} catch (err) {
				say(message(err, "Item gagal dihapus."), "err");
				void refresh();
			}
		},
		[refresh, say],
	);

	// ---- per-item choices ----

	const changeItemVoStyle = useCallback(
		(itemId: string, voStyleId: string, voiceId?: string, voiceName?: string) => {
			if (!VO_STYLE_TEMPLATES.some((v) => v.id === voStyleId)) return;
			// No voice picked: the voice step takes the first Indonesian voice of the account.
			void patchMeta(itemId, {
				voStyleId,
				elevenLabsVoiceId: voiceId || null,
				voiceName: voiceName || null,
			});
		},
		[patchMeta],
	);

	const changeItemStyle = useCallback(
		(itemId: string, styleId: string) => void patchMeta(itemId, { styleId }),
		[patchMeta],
	);

	const applyBulkStyles = useCallback(
		(ids: string[], styleId: string | null, voStyleId: string | null, voiceId?: string, voiceName?: string) => {
			for (const id of ids) {
				if (styleId) changeItemStyle(id, styleId);
				if (voStyleId) changeItemVoStyle(id, voStyleId, voiceId, voiceName);
			}
		},
		[changeItemStyle, changeItemVoStyle],
	);

	const updatePublishSettings = useCallback(
		(itemId: string, patch: Partial<PublishSettings>) => {
			const item = itemById(itemId);
			if (item) void patchMeta(itemId, { publishSettings: { ...item.publishSettings, ...patch } });
		},
		[itemById, patchMeta],
	);

	const applyBulkPublishSettings = useCallback(
		(ids: string[], patch: Partial<PublishSettings>) => {
			for (const id of ids) updatePublishSettings(id, patch);
		},
		[updatePublishSettings],
	);

	const updatePublishKit = useCallback(
		(itemId: string, patch: Partial<PublishKit>) => {
			const item = itemById(itemId);
			if (item) void patchMeta(itemId, { publishKit: { ...item.publishKit, ...patch } });
		},
		[itemById, patchMeta],
	);

	// ---- Content Review: script, caption, cover, voice over takes ----

	/** Saves the user's edit as a new script version waiting for review. Returns an error message or null. */
	const saveScript = useCallback(
		async (id: string, script: { hook: string; body: string; cta: string }) => {
			try {
				await api(`/api/v1/contents/${id}/script`, { method: "PUT", body: script });
				await refresh();
				say("Naskah disimpan. Setujui untuk membuat ulang videonya.");
				return null;
			} catch (err) {
				return message(err, "Naskah gagal disimpan.");
			}
		},
		[refresh, say],
	);

	/** A fresh AI caption and hashtags, saved on the server. Returns an error message or null. */
	const generateCaption = useCallback(
		async (id: string) => {
			try {
				await api(`/api/v1/contents/${id}/caption`, { method: "POST" });
				await refresh();
				return null;
			} catch (err) {
				return message(err, "Caption gagal dibuat.");
			}
		},
		[refresh],
	);

	const setCoverTime = useCallback(
		(id: string, sec: number | null) => void patchMeta(id, { coverTimeSec: sec === null ? null : Math.max(0, +sec.toFixed(2)) }),
		[patchMeta],
	);

	const regenerateVoice = useCallback(
		async (id: string) => {
			try {
				await api(`/api/v1/contents/${id}/voice`, { method: "POST" });
				say("Voice over baru sedang dibuat.");
			} catch (err) {
				say(message(err, "Voice over gagal dimulai."), "err");
			}
			await refresh();
		},
		[refresh, say],
	);

	const selectVoiceTake = useCallback(
		async (id: string, takeId: string) => {
			try {
				await api(`/api/v1/contents/${id}/voices/${takeId}/select`, { method: "POST" });
			} catch (err) {
				say(message(err, "Voice over gagal dipilih."), "err");
			}
			await refresh();
		},
		[refresh, say],
	);

	const rerender = useCallback(
		async (id: string) => {
			try {
				await api(`/api/v1/contents/${id}/render`, { method: "POST" });
				say("Video dirender ulang dengan voice over pilihanmu.");
			} catch (err) {
				say(message(err, "Render gagal dimulai."), "err");
			}
			await refresh();
		},
		[refresh, say],
	);

	// ---- publish (Tebar) ----

	const openPublish = useCallback(
		(ids: string[], mode: "now" | "schedule", scheduledAt?: string) => {
			const ready = ids.filter((id) => items.find((i) => i.id === id)?.renderedMp4);
			if (!ready.length) {
				say("Render videonya dulu sebelum publish.", "warn");
				return;
			}
			if (ready.length < ids.length)
				say(`${ids.length - ready.length} item dilewati karena belum punya video.`, "warn");
			setPublishDialog({ ids: ready, mode, scheduledAt });
		},
		[items, say],
	);

	/** Sends one publish request per video. Returns an error message for the dialog, or null. */
	const submitPublish = useCallback(
		async (requests: { itemId: string; body: PublishRequest }[]) => {
			const errors: string[] = [];
			for (const r of requests) {
				try {
					await api(`/api/v1/contents/${r.itemId}/publish`, { method: "POST", body: r.body });
				} catch (err) {
					const title = items.find((i) => i.id === r.itemId)?.title ?? "Video";
					errors.push(`${title}: ${message(err, "gagal dikirim")}`);
				}
			}
			await refresh();
			const sent = requests.length - errors.length;
			if (sent)
				say(
					requests[0].body.mode === "now"
						? `${sent} video dikirim ke Tebar untuk dipublish.`
						: `${sent} video dijadwalkan lewat Tebar.`,
				);
			return errors.length ? errors.join(" ") : null;
		},
		[items, refresh, say],
	);

	// ---- ideas ----

	const generateIdeas = useCallback(async () => {
		const clean = topic.trim();
		if (clean.length < 3) {
			setIdeasError("Tulis topik minimal 3 karakter.");
			return;
		}
		setIdeasError(null);
		setRequestingIdeas(true);
		try {
			const { batch } = await api<{ batch: { id: string } }>("/api/v1/batches", {
				method: "POST",
				body: { name: clean.slice(0, 120) },
			});
			await api(`/api/v1/batches/${batch.id}/generate-ideas`, {
				method: "POST",
				body: {
					count: Math.min(ideaBatchCount, MAX_IDEAS),
					topic: clean,
					platform,
					goal,
					contextInstruction,
					styleId: selectedStyleId,
					voStyleId: selectedVoStyleId,
				},
			});
			await refresh();
		} catch (err) {
			setIdeasError(message(err, "Ide gagal dibuat."));
		} finally {
			setRequestingIdeas(false);
		}
	}, [contextInstruction, goal, ideaBatchCount, platform, refresh, selectedStyleId, selectedVoStyleId, topic]);

	const queueSelectedIdeas = useCallback(
		async (selected: GeneratedIdea[]) => {
			await Promise.all(
				selected.map((idea) =>
					patchMeta(idea.id, {
						queued: true,
						styleId: idea.recommendedStyleId || selectedStyleId,
						voStyleId: selectedVoStyleId,
					}),
				),
			);
			say(selected.length > 1 ? `${selected.length} ide masuk antrean produksi` : "Ide masuk antrean produksi");
		},
		[patchMeta, say, selectedStyleId, selectedVoStyleId],
	);

	const applyDefaults = useCallback((styleId: string, voStyleId: string | null, platforms: string[]) => {
		if (allVideoTemplates().some((s) => s.id === styleId)) setSelectedStyleId(styleId);
		if (voStyleId && VO_STYLE_TEMPLATES.some((v) => v.id === voStyleId)) {
			setSelectedVoStyleId(voStyleId);
			setDefaultVoStyleId(voStyleId);
		}
		const tiktok = platforms.includes("tiktok");
		const reels = platforms.includes("ig");
		if (tiktok || reels) setPlatform(tiktok && reels ? "both" : tiktok ? "tiktok" : "reels");
	}, []);

	return {
		items,
		/** No client-side batch loop any more: work runs as server jobs. */
		runningBatch: starting ? ("automation" as const) : null,
		batchProgressText: null,
		defaultVoStyleId,
		elevenLabsVoices: voices,
		voicesFromAccount,
		onReloadVoices: () => void loadVoices(),
		topic,
		platform,
		goal,
		contextInstruction,
		selectedStyleId,
		selectedVoStyleId,
		ideaBatchCount,
		ideas,
		isGeneratingIdeas,
		ideasError: ideasError ?? batchError,
		previewRequest,
		notice,
		onDismissNotice: () => setNotice(null),
		onRefresh: refresh,
		onDefaultVoStyleChange: (voStyleId: string) => setDefaultVoStyleId(voStyleId),
		onToggleApprove: (id: string) => void toggleApprove(id),
		onApproveScripts: (ids: string[], andContinue?: boolean) => void approveScripts(ids, andContinue),
		onRewriteScript: (id: string, feedback?: string) => void rewriteScript(id, feedback),
		onRemoveItem: (id: string) => void removeItem(id),
		onChangeItemStyle: changeItemStyle,
		onChangeItemVoStyle: changeItemVoStyle,
		onApplyBulkStyles: applyBulkStyles,
		onUpdatePublishSettings: updatePublishSettings,
		onApplyBulkPublishSettings: applyBulkPublishSettings,
		onUpdatePublishKit: updatePublishKit,
		onGenerateCaption: generateCaption,
		onSaveScript: saveScript,
		onSetCoverTime: setCoverTime,
		onRegenerateVoice: (id: string) => void regenerateVoice(id),
		onSelectVoiceTake: (id: string, takeId: string) => void selectVoiceTake(id, takeId),
		onRerender: (id: string) => void rerender(id),
		onPublishItem: (id: string) => openPublish([id], "now"),
		onPublishItems: (ids: string[]) => openPublish(ids, "now"),
		onSchedulePublish: (id: string, iso: string) => openPublish([id], "schedule", iso),
		onSchedulePublishItems: (ids: string[], iso: string) => openPublish(ids, "schedule", iso),
		publishDialog,
		publishDialogItems: publishDialog
			? items.filter((i) => publishDialog.ids.includes(i.id))
			: [],
		onClosePublish: () => setPublishDialog(null),
		onSubmitPublish: submitPublish,
		onStartItemAutomation: startItemAutomation,
		onStartBulkAutomation: startBulkAutomation,
		onStopItem: (id: string) => void stopItem(id),
		onStopBatch: () => void stopAll(),
		onTopicChange: setTopic,
		onPlatformChange: setPlatform,
		onGoalChange: setGoal,
		onContextInstructionChange: setContextInstruction,
		onStyleSelect: setSelectedStyleId,
		onVoStyleSelect: setSelectedVoStyleId,
		onIdeaBatchCountChange: setIdeaBatchCount,
		onGenerateIdeas: () => void generateIdeas(),
		onQueueSelectedIdeas: (selected: GeneratedIdea[]) => void queueSelectedIdeas(selected),
		onApplyDefaults: applyDefaults,
		onOpenPreview: setPreviewRequest,
		onClosePreview: () => setPreviewRequest(null),
	};
}

export type Studio = ReturnType<typeof useStudioApi>;

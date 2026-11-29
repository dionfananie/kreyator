import { selectAIProvider } from "./ai/provider";
import { parseKnowledge } from "./ai/knowledge";
import { resolveTemplate } from "./templates";
import {
	generateIdeas,
	generateScript,
	generateStoryboard,
	type ChannelBrief,
} from "./ai/tasks";
import { VO_STYLE_TEMPLATES } from "../app/features/studio/presets";
import type { AppEnv, JobParams } from "./env";
import { ApiError } from "./http";
import { advance, newJob } from "./automation";
import { runPublication } from "./publish";
import { indonesianVoices, listVoices, speakWithTimestamps } from "./providers/elevenlabs";
import { renderVideo } from "./render/client";
import { joinNarration, timingFromAlignment } from "./voice";
import { keyFor, linkKind } from "./repositories/connectors";
import { buildPiece, type PieceScene } from "./render/piece";
import {
	createContent,
	failContent,
	getBatch,
	getChannel,
	addVoiceTake,
	getContent,
	getJob,
	latestScript,
	listAssets,
	mergeMeta,
	moveStage,
	parseMeta,
	saveScript,
	saveStoryboard,
	saveVideoAsset,
	selectedVoiceTake,
	setBatchStatus,
	updateJob,
} from "./repositories/content";

// One function per job kind. The Workflow calls `runJob` inside a durable step
// (so it retries); `npm run dev` has no Workflows binding and calls it directly.
// Business rules live here, not in prompts: the AI only returns text.

/** Thrown when the user cancelled the job while the AI was working. */
class JobCancelled extends Error {}

/** Jobs run in a workspace; its owner's connected LLMs and Settings decide the AI. */
async function aiFor(env: AppEnv, workspaceId: string) {
	const ws = await env.DB
		.prepare("select owner_user_id from workspaces where id = ?")
		.bind(workspaceId)
		.first<{ owner_user_id: string }>();
	if (!ws) throw new ApiError(404, "NOT_FOUND", "Workspace not found.");
	return selectAIProvider(env, ws.owner_user_id);
}

/** Called after each AI answer, before anything is written. */
async function ensureActive(db: D1Database, jobId: string) {
	const job = await getJob(db, jobId);
	if (job.status !== "running") throw new JobCancelled();
}

const brief = (c: {
	name: string;
	description: string;
	platform: string;
	contentStyle: string;
	knowledge?: unknown;
}): ChannelBrief => ({ ...c, knowledge: parseKnowledge(c.knowledge) });

export async function runJob(env: AppEnv, params: JobParams): Promise<void> {
	const db = env.DB;
	const job = await getJob(db, params.jobId);
	if (job.status !== "queued" && job.status !== "running") return;
	await updateJob(db, job.id, { status: "running", startedAt: Date.now() });
	try {
		if (job.kind === "ideas") await runIdeas(env, job.workspaceId, job.batchId!, params);
		else if (job.kind === "script") await runScript(env, job.workspaceId, job.contentId!, params);
		else if (job.kind === "voice") await runVoice(env, job.workspaceId, job.contentId!, params);
		else if (job.kind === "render") await runRender(env, job.workspaceId, job.contentId!, params);
		else if (job.kind === "publish") await runPublication(env, job.workspaceId, params.publicationId!);
		else await runStoryboard(env, job.workspaceId, job.contentId!, params);
		await updateJob(db, job.id, { status: "succeeded", completedAt: Date.now() }, { onlyIfRunning: true });
		if (job.contentId && CHAIN_KINDS.includes(job.kind)) await continueChain(env, job.workspaceId, job.contentId);
	} catch (err) {
		if (err instanceof JobCancelled) return;
		const code = err instanceof ApiError ? err.code : "INTERNAL";
		const message = err instanceof ApiError ? err.message : "The job failed unexpectedly.";
		const changed = await updateJob(
			db,
			job.id,
			{ status: "failed", errorCode: code, errorMessage: message, completedAt: Date.now() },
			{ onlyIfRunning: true },
		);
		if (!changed) return; // cancelled meanwhile; the cancel already updated the item
		if (job.batchId) await setBatchStatus(db, job.batchId, "failed");
		// A failed publish leaves the video as it was; the publication row carries the error.
		if (job.contentId && job.kind !== "publish") await failContent(db, job.workspaceId, job.contentId);
		// The error shows on the item; automation stops until the user starts it again.
		if (job.contentId)
			await mergeMeta(db, job.workspaceId, job.contentId, { autoRun: false, automationNote: null }).catch(() => undefined);
		// A failed item waits for the user's Retry; the Workflow step only
		// re-runs after a crash, when the job is still "running".
		if (!(err instanceof ApiError)) console.error(err);
	}
}

async function runIdeas(env: AppEnv, workspaceId: string, batchId: string, params: JobParams) {
	const batch = await getBatch(env.DB, workspaceId, batchId);
	const channel = await getChannel(env.DB, workspaceId, batch.channelId);
	await setBatchStatus(env.DB, batchId, "generating");
	const b = params.brief;
	const ideas = await generateIdeas(await aiFor(env, workspaceId), brief(channel), params.count ?? 5, {
		topic: b?.topic ?? batch.name,
		platform: b?.platform,
		goal: b?.goal,
		contextInstruction: b?.contextInstruction,
		template: await resolveTemplate(env.DB, workspaceId, b?.styleId),
	});
	await ensureActive(env.DB, params.jobId);
	for (const idea of ideas)
		await createContent(env.DB, workspaceId, {
			channelId: channel.id,
			batchId,
			title: idea.title,
			topic: idea.topic,
			stage: "idea",
			meta: {
				hook: idea.hook || idea.title,
				keywords: idea.keywords,
				caption: idea.caption,
				durationSec: idea.durationSec,
				platform: b?.platform,
				goal: b?.goal,
				contextInstruction: b?.contextInstruction,
				styleId: b?.styleId,
				voStyleId: b?.voStyleId,
				queued: false,
			},
		});
	await setBatchStatus(env.DB, batchId, "ready");
}

async function runScript(env: AppEnv, workspaceId: string, contentId: string, params: JobParams) {
	const content = await getContent(env.DB, workspaceId, contentId);
	const channel = await getChannel(env.DB, workspaceId, content.channelId!);
	const meta = parseMeta(content.meta);
	// With a prompt, the AI revises the current script (including the user's own edits).
	const current = params.feedback ? await latestScript(env.DB, contentId) : null;
	await moveStage(env.DB, workspaceId, contentId, "script_generating");
	const script = await generateScript(
		await aiFor(env, workspaceId),
		brief(channel),
		{
			title: content.title,
			topic: content.topic,
			hook: typeof meta.hook === "string" ? meta.hook : undefined,
			durationSec: typeof meta.durationSec === "number" ? meta.durationSec : undefined,
			contextInstruction:
				typeof meta.contextInstruction === "string" ? meta.contextInstruction : undefined,
			template: await resolveTemplate(env.DB, workspaceId, meta.styleId),
		},
		params.feedback,
		current,
	);
	await ensureActive(env.DB, params.jobId);
	await saveScript(env.DB, contentId, script);
	await moveStage(env.DB, workspaceId, contentId, "script_review");
}

async function runStoryboard(env: AppEnv, workspaceId: string, contentId: string, params: JobParams) {
	const content = await getContent(env.DB, workspaceId, contentId);
	const channel = await getChannel(env.DB, workspaceId, content.channelId!);
	const script = await latestScript(env.DB, contentId);
	if (!script || script.status !== "approved")
		throw new ApiError(409, "SCRIPT_NOT_APPROVED", "Approve the script first.");
	await moveStage(env.DB, workspaceId, contentId, "storyboard_generating");
	const storyboard = await generateStoryboard(await aiFor(env, workspaceId), brief(channel), script, {
		template: await resolveTemplate(env.DB, workspaceId, parseMeta(content.meta).styleId),
	});
	await ensureActive(env.DB, params.jobId);
	await saveStoryboard(env.DB, contentId, storyboard);
	// Media stages (assets, voice, render) need providers that arrive in later
	// phases; the item waits at `asset_generating` until then.
	await moveStage(env.DB, workspaceId, contentId, "asset_generating");
}

async function storyboardScenes(db: D1Database, contentId: string): Promise<PieceScene[]> {
	const board = (await listAssets(db, contentId)).find((a) => a.type === "storyboard");
	if (!board) throw new ApiError(409, "NO_STORYBOARD", "Susun storyboard dulu.");
	return ((JSON.parse(board.metadata) as { scenes?: PieceScene[] }).scenes ?? []).map((s) => ({
		narration: String(s.narration ?? ""),
		onScreenText: String(s.onScreenText ?? ""),
		visual: String(s.visual ?? ""),
		seconds: Number(s.seconds) || 4,
	}));
}

async function ownerOf(env: AppEnv, workspaceId: string) {
	const ws = await env.DB
		.prepare("select owner_user_id from workspaces where id = ?")
		.bind(workspaceId)
		.first<{ owner_user_id: string }>();
	if (!ws) throw new ApiError(404, "NOT_FOUND", "Workspace not found.");
	return ws.owner_user_id;
}

/** The item's voice choice: the voice picked in the Voice style dialog (if any) and its delivery style. */
export function voiceOf(meta: Record<string, unknown>) {
	const vo = VO_STYLE_TEMPLATES.find((v) => v.id === meta.voStyleId) ?? VO_STYLE_TEMPLATES[0];
	return {
		voiceId: typeof meta.elevenLabsVoiceId === "string" && meta.elevenLabsVoiceId ? meta.elevenLabsVoiceId : null,
		voiceName: typeof meta.voiceName === "string" && meta.voiceName ? meta.voiceName : null,
		voStyleId: vo.id,
		settings: vo.voiceSettings,
	};
}

/** Stages from which a new voice over take leaves the stage alone (the video stays publishable). */
const HAS_VIDEO = ["completed", "revision_required"];

/**
 * Voice over from the user's own ElevenLabs account: the whole narration in one
 * call with character timing, stored in R2 with the scene lengths and subtitle
 * cues cut from it. Every run adds a take (kept up to MAX_VOICE_TAKES) and
 * selects it; the render then follows the selected take.
 */
async function runVoice(env: AppEnv, workspaceId: string, contentId: string, params: JobParams) {
	if (!env.MEDIA) throw new ApiError(503, "STORAGE_NOT_CONFIGURED", "Penyimpanan audio belum disiapkan di server.");
	const content = await getContent(env.DB, workspaceId, contentId);
	const scenes = await storyboardScenes(env.DB, contentId);
	const narrations = scenes.map((s) => s.narration).filter((n) => n.trim());
	if (narrations.length !== scenes.length || !narrations.length)
		throw new ApiError(409, "NO_NARRATION", "Ada adegan tanpa narasi. Susun ulang storyboard.");
	const owner = await ownerOf(env, workspaceId);
	const cred = {
		token: await keyFor(env, owner, "elevenlabs"),
		kind: (await linkKind(env, owner, "elevenlabs")) ?? ("key" as const),
	};
	const choice = voiceOf(parseMeta(content.meta));
	let { voiceId, voiceName } = choice;
	if (!voiceId) {
		// Nothing picked yet: the first Indonesian voice of the account (own voices first).
		const first = indonesianVoices((await listVoices(env, cred)).voices)[0];
		if (!first)
			throw new ApiError(
				409,
				"NO_INDONESIAN_VOICE",
				"Belum ada suara Indonesia di akun ElevenLabs-mu. Tambahkan dari Voice Library ElevenLabs, lalu pilih di Voice style.",
			);
		voiceId = first.voiceId;
		voiceName = first.name;
	}

	const keepStage = HAS_VIDEO.includes(content.stage);
	if (!keepStage) await moveStage(env.DB, workspaceId, contentId, "voice_generating");
	const speech = await speakWithTimestamps(env, cred, voiceId, joinNarration(narrations), choice.settings);
	await ensureActive(env.DB, params.jobId);
	const timing = timingFromAlignment(narrations, speech.alignment);

	const key = `audio/${contentId}/${params.jobId}.mp3`;
	await env.MEDIA.put(key, speech.audio, { httpMetadata: { contentType: "audio/mpeg" } });
	const { dropped } = await addVoiceTake(env.DB, workspaceId, contentId, {
		storageKey: key,
		provider: "elevenlabs",
		metadata: {
			voiceId,
			voiceName,
			voStyleId: choice.voStyleId,
			model: "eleven_multilingual_v2",
			sizeBytes: speech.audio.byteLength,
			...timing,
		},
	});
	for (const old of dropped) await env.MEDIA.delete(old);
	if (!keepStage) await moveStage(env.DB, workspaceId, contentId, "voice_ready");
}

/** Base64 for a large byte array without blowing the argument limit. */
function toBase64(bytes: Uint8Array) {
	let s = "";
	for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return btoa(s);
}

/**
 * Storyboard -> HTML motion piece -> MP4 in the render Container -> R2.
 * With a voice over, scene lengths and subtitles follow the audio and the
 * audio is muxed in; without one the video is silent with burned-in subtitles.
 */
async function runRender(env: AppEnv, workspaceId: string, contentId: string, params: JobParams) {
	if (!env.MEDIA)
		throw new ApiError(503, "STORAGE_NOT_CONFIGURED", "Penyimpanan video belum disiapkan di server.");
	const content = await getContent(env.DB, workspaceId, contentId);
	let scenes = await storyboardScenes(env.DB, contentId);
	const meta = parseMeta(content.meta);
	// The selected voice over take, when it matches this storyboard.
	const audioAsset = await selectedVoiceTake(env.DB, contentId, meta);
	const voice = audioAsset ? (parseMeta(audioAsset.metadata) as { sceneSeconds?: number[]; cues?: [number, number, string][] }) : null;
	const voiceFits = Boolean(voice?.sceneSeconds && voice.sceneSeconds.length === scenes.length && audioAsset?.storageKey);
	let audioBase64: string | undefined;
	if (voiceFits) {
		const obj = await env.MEDIA.get(audioAsset!.storageKey!);
		if (obj) {
			audioBase64 = toBase64(new Uint8Array(await obj.arrayBuffer()));
			scenes = scenes.map((s, i) => ({ ...s, seconds: voice!.sceneSeconds![i] }));
		}
	}
	const template = await resolveTemplate(env.DB, workspaceId, meta.styleId);
	const styleId = template.id;

	await moveStage(env.DB, workspaceId, contentId, "rendering");
	const piece = buildPiece({
		title: content.title,
		scenes,
		look: template.look,
		cues: audioBase64 ? voice?.cues : undefined,
	});
	const out = await renderVideo(env, { html: piece.html, durationSec: piece.durationSec, ...(audioBase64 ? { audioBase64, audioExt: "mp3" } : {}) });
	await ensureActive(env.DB, params.jobId);

	const key = `renders/${contentId}/${params.jobId}.mp4`;
	await env.MEDIA.put(key, out.bytes, { httpMetadata: { contentType: "video/mp4" } });
	const replaced = await saveVideoAsset(env.DB, contentId, {
		storageKey: key,
		metadata: {
			sizeBytes: out.bytes.byteLength,
			durationSec: piece.durationSec,
			renderMs: out.ms,
			frames: out.frames,
			qaPass: out.qaPass,
			qaMin: out.qaMin,
			warnings: out.warnings,
			styleId,
			look: piece.look,
			withVoice: Boolean(audioBase64),
			voiceTakeId: audioBase64 ? audioAsset!.id : null,
		},
	});
	for (const old of replaced) if (old !== key) await env.MEDIA.delete(old);

	await moveStage(env.DB, workspaceId, contentId, "quality_check");
	await moveStage(env.DB, workspaceId, contentId, out.qaPass ? "completed" : "revision_required");
}

// ------------------------------------------------------------------- chain

const CHAIN_KINDS = ["script", "storyboard", "voice", "render"];

/**
 * An item started with "Start Automation" keeps going on its own: the next
 * step is queued as soon as one finishes (see server/automation.ts for the
 * rules). Serial jobs are only queued here; the queue loop or the workflow's
 * "start-next" step starts them. A publish job starts right away.
 */
async function continueChain(env: AppEnv, workspaceId: string, contentId: string) {
	try {
		const content = await getContent(env.DB, workspaceId, contentId);
		if (parseMeta(content.meta).autoRun !== true) return;
		const result = await advance(env, workspaceId, contentId, async (kind, extra) => {
			const job = await newJob(env, workspaceId, contentId, kind, extra ?? {});
			if (SERIAL_KINDS.includes(kind)) return;
			const params = { jobId: job.id, ...(extra ?? {}) };
			if (env.CONTENT_WORKFLOW) await startOnWorkflow(env, params);
			else await runJob(env, params);
		}, { auto: true });
		// Publishing is the last step: the item no longer runs on its own.
		if ("started" in result && result.started === "publish")
			await mergeMeta(env.DB, workspaceId, contentId, { autoRun: false, automationNote: null });
		if ("stopped" in result)
			await mergeMeta(env.DB, workspaceId, contentId, {
				automationNote: result.note,
				...(result.stopped === "needs_approval" ? {} : { autoRun: false }),
			});
	} catch (err) {
		console.error("[chain]", err);
		await mergeMeta(env.DB, workspaceId, contentId, {
			autoRun: false,
			automationNote: err instanceof ApiError ? err.message : "Automation berhenti karena error.",
		}).catch(() => undefined);
	}
}

// ------------------------------------------------------------------- queue
//
// Script, storyboard and render jobs run one at a time per workspace: bulk
// automation queues them and each starts when the previous one is done, so
// renders never compete for the render machine. Ideas and publish jobs are
// user-triggered and light, so they start right away.

type WaitUntil = { waitUntil(promise: Promise<unknown>): void } | null;

const SERIAL_KINDS = ["script", "storyboard", "voice", "render"];
const SERIAL_SQL = SERIAL_KINDS.map((k) => `'${k}'`).join(",");
/** A running job older than this no longer holds the queue (a crashed run). */
const STALE_RUNNING_MS = 15 * 60 * 1000;

/**
 * Atomically takes the oldest queued serial job of the workspace, but only
 * when none is running. One statement, so two callers cannot both win.
 */
async function claimNext(db: D1Database, workspaceId: string): Promise<JobParams | null> {
	const now = Date.now();
	const row = await db
		.prepare(
			`update production_jobs set status = 'running', started_at = ?
			 where id = (
			   select id from production_jobs
			   where workspace_id = ? and kind in (${SERIAL_SQL}) and status = 'queued'
			   order by created_at limit 1
			 )
			 and not exists (
			   select 1 from production_jobs
			   where workspace_id = ? and kind in (${SERIAL_SQL}) and status = 'running' and started_at > ?
			 )
			 returning id, params`,
		)
		.bind(now, workspaceId, workspaceId, now - STALE_RUNNING_MS)
		.first<{ id: string; params: string }>();
	if (!row) return null;
	let params: Partial<JobParams> = {};
	try {
		params = JSON.parse(row.params) as Partial<JobParams>;
	} catch {
		params = {};
	}
	return { ...params, jobId: row.id };
}

async function startOnWorkflow(env: AppEnv, params: JobParams) {
	const instance = await env.CONTENT_WORKFLOW!.create({ id: params.jobId, params });
	await updateJob(env.DB, params.jobId, { workflowId: instance.id });
}

/**
 * Starts the next queued serial job if the workspace has none running.
 * With Workflows each job is its own instance and calls this again when it
 * ends; without (npm run dev) one background loop works through the queue.
 */
export async function pumpQueue(env: AppEnv, ctx: WaitUntil, workspaceId: string) {
	const next = await claimNext(env.DB, workspaceId);
	if (!next) return;
	if (env.CONTENT_WORKFLOW) return startOnWorkflow(env, next);
	const loop = async () => {
		let current: JobParams | null = next;
		while (current) {
			await runJob(env, current).catch((err) => console.error(err));
			current = await claimNext(env.DB, workspaceId);
		}
	};
	if (ctx) ctx.waitUntil(loop());
	else await loop();
}

/** Saves the job's parameters, then queues it (serial kinds) or starts it. */
export async function dispatchJob(env: AppEnv, ctx: { waitUntil(promise: Promise<unknown>): void }, params: JobParams) {
	const job = await getJob(env.DB, params.jobId);
	const { jobId: _id, ...rest } = params;
	await env.DB
		.prepare("update production_jobs set params = ? where id = ?")
		.bind(JSON.stringify(rest), params.jobId)
		.run();
	if (SERIAL_KINDS.includes(job.kind)) return pumpQueue(env, ctx, job.workspaceId);
	if (env.CONTENT_WORKFLOW) return startOnWorkflow(env, params);
	ctx.waitUntil(runJob(env, params).catch((err) => console.error(err)));
}

/** Called when a job ends outside the normal flow (cancel), so the queue moves on. */
export async function afterJobEnded(env: AppEnv, ctx: WaitUntil, jobId: string) {
	const job = await getJob(env.DB, jobId);
	if (SERIAL_KINDS.includes(job.kind)) await pumpQueue(env, ctx, job.workspaceId);
}

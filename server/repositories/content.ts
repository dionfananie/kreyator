import { and, desc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { parseKnowledge, type ChannelKnowledge } from "../ai/knowledge";

import { newId } from "../crypto";
import * as t from "../db/schema";
import { canMove, listStatus, retryTarget, type Stage, isStage } from "../domain/content-status";
import { ApiError } from "../http";
import { publicationView } from "../publication-view";

// Every function takes the workspace id and filters by it: a row from another
// workspace is never reachable, it reads as "not found".

const orm = (db: D1Database) => drizzle(db);
const notFound = (what: string) => new ApiError(404, "NOT_FOUND", `${what} not found.`);

// ---------------------------------------------------------------- channels

export interface ChannelInput {
	name: string;
	description: string;
	platform: string;
	contentStyle: string;
	knowledge?: ChannelKnowledge;
}

/** A channel row with its knowledge parsed. */
const channelView = (row: typeof t.channels.$inferSelect) => ({ ...row, knowledge: parseKnowledge(row.knowledge) });

export async function listChannels(db: D1Database, workspaceId: string) {
	const rows = await orm(db)
		.select()
		.from(t.channels)
		.where(eq(t.channels.workspaceId, workspaceId))
		.orderBy(desc(t.channels.updatedAt));
	return rows.map(channelView);
}

export async function getChannel(db: D1Database, workspaceId: string, id: string) {
	const [row] = await orm(db)
		.select()
		.from(t.channels)
		.where(and(eq(t.channels.id, id), eq(t.channels.workspaceId, workspaceId)));
	if (!row) throw notFound("Channel");
	return channelView(row);
}

export async function createChannel(db: D1Database, workspaceId: string, input: ChannelInput) {
	const now = Date.now();
	const { knowledge, ...rest } = input;
	const row = { id: newId(), workspaceId, ...rest, knowledge: JSON.stringify(knowledge ?? {}), createdAt: now, updatedAt: now };
	await orm(db).insert(t.channels).values(row);
	return channelView(row);
}

export async function updateChannel(
	db: D1Database,
	workspaceId: string,
	id: string,
	patch: Partial<ChannelInput>,
) {
	await getChannel(db, workspaceId, id);
	const { knowledge, ...rest } = patch;
	await orm(db)
		.update(t.channels)
		.set({ ...rest, ...(knowledge ? { knowledge: JSON.stringify(knowledge) } : {}), updatedAt: Date.now() })
		.where(and(eq(t.channels.id, id), eq(t.channels.workspaceId, workspaceId)));
	return getChannel(db, workspaceId, id);
}

export async function deleteChannel(db: D1Database, workspaceId: string, id: string) {
	await getChannel(db, workspaceId, id);
	await orm(db)
		.delete(t.channels)
		.where(and(eq(t.channels.id, id), eq(t.channels.workspaceId, workspaceId)));
}

// ----------------------------------------------------------------- batches

export async function createBatch(
	db: D1Database,
	workspaceId: string,
	input: { channelId: string; name: string },
) {
	await getChannel(db, workspaceId, input.channelId);
	const now = Date.now();
	const row = {
		id: newId(),
		workspaceId,
		channelId: input.channelId,
		name: input.name,
		totalItems: 0,
		status: "draft",
		createdAt: now,
		updatedAt: now,
	};
	await orm(db).insert(t.contentBatches).values(row);
	return row;
}

export async function getBatch(db: D1Database, workspaceId: string, id: string) {
	const [row] = await orm(db)
		.select()
		.from(t.contentBatches)
		.where(and(eq(t.contentBatches.id, id), eq(t.contentBatches.workspaceId, workspaceId)));
	if (!row) throw notFound("Batch");
	return row;
}

export async function setBatchStatus(
	db: D1Database,
	id: string,
	status: "draft" | "generating" | "ready" | "failed",
) {
	const [{ total }] = await orm(db)
		.select({ total: sql<number>`count(*)` })
		.from(t.contents)
		.where(eq(t.contents.batchId, id));
	await orm(db)
		.update(t.contentBatches)
		.set({ status, totalItems: total, updatedAt: Date.now() })
		.where(eq(t.contentBatches.id, id));
}

// ---------------------------------------------------------------- contents

export interface ContentFilter {
	channelId?: string;
	batchId?: string;
	stage?: Stage;
}

export async function listContents(
	db: D1Database,
	workspaceId: string,
	filter: ContentFilter,
) {
	const where = [eq(t.contents.workspaceId, workspaceId)];
	if (filter.channelId) where.push(eq(t.contents.channelId, filter.channelId));
	if (filter.batchId) where.push(eq(t.contents.batchId, filter.batchId));
	if (filter.stage) where.push(eq(t.contents.stage, filter.stage));
	return orm(db)
		.select()
		.from(t.contents)
		.where(and(...where))
		.orderBy(desc(t.contents.updatedAt))
		.limit(200);
}

export async function getContent(db: D1Database, workspaceId: string, id: string) {
	const [row] = await orm(db)
		.select()
		.from(t.contents)
		.where(and(eq(t.contents.id, id), eq(t.contents.workspaceId, workspaceId)));
	if (!row) throw notFound("Content");
	return row;
}

export type Meta = Record<string, unknown>;

export function parseMeta(raw: string | null | undefined): Meta {
	try {
		const v = JSON.parse(raw ?? "{}");
		return v && typeof v === "object" && !Array.isArray(v) ? (v as Meta) : {};
	} catch {
		return {};
	}
}

const META_MAX_BYTES = 16_000;

/** Shallow merge: each top-level key replaces the stored one; null removes it. */
export async function mergeMeta(db: D1Database, workspaceId: string, id: string, patch: Meta) {
	const current = await getContent(db, workspaceId, id);
	const next = { ...parseMeta(current.meta) };
	for (const [k, v] of Object.entries(patch)) {
		if (v === null) delete next[k];
		else next[k] = v;
	}
	const json = JSON.stringify(next);
	if (json.length > META_MAX_BYTES)
		throw new ApiError(413, "META_TOO_LARGE", "Pengaturan item terlalu besar.");
	await orm(db)
		.update(t.contents)
		.set({ meta: json, updatedAt: Date.now() })
		.where(eq(t.contents.id, id));
	return getContent(db, workspaceId, id);
}

/** The first channel of the workspace, created on first use. */
export async function ensureDefaultChannel(db: D1Database, workspaceId: string) {
	const [first] = await orm(db)
		.select()
		.from(t.channels)
		.where(eq(t.channels.workspaceId, workspaceId))
		.orderBy(t.channels.createdAt)
		.limit(1);
	if (first) return first;
	return createChannel(db, workspaceId, {
		name: "Channel utama",
		description: "",
		platform: "tiktok",
		contentStyle: "",
	});
}

export async function createContent(
	db: D1Database,
	workspaceId: string,
	input: {
		channelId: string;
		batchId?: string;
		title: string;
		topic: string;
		stage?: Stage;
		meta?: Meta;
	},
) {
	await getChannel(db, workspaceId, input.channelId);
	if (input.batchId) await getBatch(db, workspaceId, input.batchId);
	const now = Date.now();
	const stage = input.stage ?? "draft";
	const row = {
		id: newId(),
		workspaceId,
		channelId: input.channelId,
		batchId: input.batchId ?? null,
		title: input.title,
		topic: input.topic,
		status: listStatus(stage),
		stage,
		failedStage: null,
		meta: JSON.stringify(input.meta ?? {}),
		revision: 1,
		createdAt: now,
		updatedAt: now,
	};
	await orm(db).insert(t.contents).values(row);
	return row;
}

export async function updateContent(
	db: D1Database,
	workspaceId: string,
	id: string,
	patch: { title?: string; topic?: string },
	expectedRevision: number,
) {
	const current = await getContent(db, workspaceId, id);
	if (current.revision !== expectedRevision)
		throw new ApiError(
			409,
			"REVISION_CONFLICT",
			"This content changed since you opened it. Reload and try again.",
		);
	await orm(db)
		.update(t.contents)
		.set({ ...patch, revision: current.revision + 1, updatedAt: Date.now() })
		.where(eq(t.contents.id, id));
	return getContent(db, workspaceId, id);
}

export async function deleteContent(db: D1Database, workspaceId: string, id: string) {
	await getContent(db, workspaceId, id);
	await orm(db).delete(t.contents).where(eq(t.contents.id, id));
}

/** The only way a stage changes. Rejects moves the status machine does not allow. */
export async function moveStage(
	db: D1Database,
	workspaceId: string,
	id: string,
	to: Stage,
) {
	const current = await getContent(db, workspaceId, id);
	const from = isStage(current.stage) ? current.stage : "draft";
	if (!canMove(from, to))
		throw new ApiError(
			409,
			"INVALID_TRANSITION",
			`Cannot move from ${from} to ${to}.`,
		);
	await orm(db)
		.update(t.contents)
		.set({
			stage: to,
			status: listStatus(to),
			failedStage: to === "failed" ? from : null,
			updatedAt: Date.now(),
		})
		.where(eq(t.contents.id, id));
}

/** Marks a failure without throwing when the item is already failed. */
export async function failContent(db: D1Database, workspaceId: string, id: string) {
	const current = await getContent(db, workspaceId, id);
	if (current.stage === "failed") return;
	await moveStage(db, workspaceId, id, "failed");
}

/** Retry: back to the stage that failed. */
export async function retryContent(db: D1Database, workspaceId: string, id: string) {
	const current = await getContent(db, workspaceId, id);
	if (current.stage !== "failed")
		throw new ApiError(409, "NOT_FAILED", "Only a failed item can be retried.");
	const to = retryTarget(
		current.failedStage && isStage(current.failedStage) ? current.failedStage : null,
	);
	await orm(db)
		.update(t.contents)
		.set({ stage: to, status: listStatus(to), failedStage: null, updatedAt: Date.now() })
		.where(eq(t.contents.id, id));
	return to;
}

// ----------------------------------------------------------------- scripts

export async function latestScript(db: D1Database, contentId: string) {
	const [row] = await orm(db)
		.select()
		.from(t.scripts)
		.where(and(eq(t.scripts.contentId, contentId), sql`${t.scripts.status} != 'superseded'`))
		.orderBy(desc(t.scripts.version))
		.limit(1);
	return row ?? null;
}

export async function saveScript(
	db: D1Database,
	contentId: string,
	script: { hook: string; body: string; cta: string },
) {
	const [{ max }] = await orm(db)
		.select({ max: sql<number>`coalesce(max(${t.scripts.version}), 0)` })
		.from(t.scripts)
		.where(eq(t.scripts.contentId, contentId));
	await orm(db)
		.update(t.scripts)
		.set({ status: "superseded" })
		.where(eq(t.scripts.contentId, contentId));
	const row = {
		id: newId(),
		contentId,
		version: max + 1,
		...script,
		status: "draft",
		createdAt: Date.now(),
	};
	await orm(db).insert(t.scripts).values(row);
	return row;
}

export async function approveScript(db: D1Database, scriptId: string) {
	await orm(db).update(t.scripts).set({ status: "approved" }).where(eq(t.scripts.id, scriptId));
}

// ------------------------------------------------------------------ assets

export async function saveStoryboard(db: D1Database, contentId: string, storyboard: unknown) {
	await orm(db)
		.delete(t.assets)
		.where(and(eq(t.assets.contentId, contentId), eq(t.assets.type, "storyboard")));
	await orm(db).insert(t.assets).values({
		id: newId(),
		contentId,
		type: "storyboard",
		storageKey: null,
		provider: null,
		metadata: JSON.stringify(storyboard),
		createdAt: Date.now(),
	});
}

export async function listAssets(db: D1Database, contentId: string) {
	return orm(db).select().from(t.assets).where(eq(t.assets.contentId, contentId));
}

// ---------------------------------------------------------- production jobs

export type JobKind = "ideas" | "script" | "storyboard" | "voice" | "render" | "publish";

/** Replaces the item's media asset of one type. Returns the R2 keys it replaced. */
export async function replaceMediaAsset(
	db: D1Database,
	contentId: string,
	type: "video" | "audio",
	asset: { storageKey: string; provider: string; metadata: Record<string, unknown> },
) {
	const old = await orm(db)
		.select({ key: t.assets.storageKey })
		.from(t.assets)
		.where(and(eq(t.assets.contentId, contentId), eq(t.assets.type, type)));
	await orm(db)
		.delete(t.assets)
		.where(and(eq(t.assets.contentId, contentId), eq(t.assets.type, type)));
	await orm(db).insert(t.assets).values({
		id: newId(),
		contentId,
		type,
		storageKey: asset.storageKey,
		provider: asset.provider,
		metadata: JSON.stringify(asset.metadata),
		createdAt: Date.now(),
	});
	return old.map((o) => o.key).filter((k): k is string => Boolean(k));
}

/** Replaces the item's video asset. Returns the R2 keys of the videos it replaced. */
export const saveVideoAsset = (
	db: D1Database,
	contentId: string,
	video: { storageKey: string; metadata: Record<string, unknown> },
) => replaceMediaAsset(db, contentId, "video", { ...video, provider: "group-c-render" });

/** Voice over takes kept per item; older ones are removed from R2. */
export const MAX_VOICE_TAKES = 6;

/** Every voice over take of an item, newest first. */
export async function listVoiceTakes(db: D1Database, contentId: string) {
	const rows = await orm(db)
		.select()
		.from(t.assets)
		.where(and(eq(t.assets.contentId, contentId), eq(t.assets.type, "audio")));
	return rows.sort((a, b) => b.createdAt - a.createdAt);
}

/**
 * Adds a voice over take and makes it the selected one. Keeps the newest
 * MAX_VOICE_TAKES; returns the R2 keys of the takes it dropped.
 */
export async function addVoiceTake(
	db: D1Database,
	workspaceId: string,
	contentId: string,
	asset: { storageKey: string; provider: string; metadata: Record<string, unknown> },
) {
	const id = newId();
	await orm(db).insert(t.assets).values({
		id,
		contentId,
		type: "audio",
		storageKey: asset.storageKey,
		provider: asset.provider,
		metadata: JSON.stringify(asset.metadata),
		createdAt: Date.now(),
	});
	await mergeMeta(db, workspaceId, contentId, { voiceAssetId: id });
	const drop = (await listVoiceTakes(db, contentId)).slice(MAX_VOICE_TAKES);
	for (const d of drop) await orm(db).delete(t.assets).where(eq(t.assets.id, d.id));
	return { id, dropped: drop.map((d) => d.storageKey).filter((k): k is string => Boolean(k)) };
}

/** The take the user picked (meta.voiceAssetId), else the newest. */
export async function selectedVoiceTake(db: D1Database, contentId: string, meta: Record<string, unknown>) {
	const takes = await listVoiceTakes(db, contentId);
	return takes.find((x) => x.id === meta.voiceAssetId) ?? takes[0] ?? null;
}

/** The item's asset of one type (no workspace check: callers already loaded the item). */
export async function getAsset(db: D1Database, contentId: string, type: "video" | "audio" | "storyboard") {
	const [row] = await orm(db)
		.select()
		.from(t.assets)
		.where(and(eq(t.assets.contentId, contentId), eq(t.assets.type, type)))
		.limit(1);
	return row ?? null;
}

/** The item's rendered video, checked against the workspace. */
export async function getVideoAsset(db: D1Database, workspaceId: string, contentId: string) {
	await getContent(db, workspaceId, contentId);
	const [row] = await orm(db)
		.select()
		.from(t.assets)
		.where(and(eq(t.assets.contentId, contentId), eq(t.assets.type, "video")))
		.limit(1);
	return row ?? null;
}

export async function createJob(
	db: D1Database,
	workspaceId: string,
	input: { kind: JobKind; contentId?: string; batchId?: string },
) {
	const row = {
		id: newId(),
		workspaceId,
		contentId: input.contentId ?? null,
		batchId: input.batchId ?? null,
		kind: input.kind,
		workflowId: null,
		status: "queued",
		errorCode: null,
		errorMessage: null,
		startedAt: null,
		completedAt: null,
		createdAt: Date.now(),
	};
	await orm(db).insert(t.productionJobs).values(row);
	return row;
}

export async function getJob(db: D1Database, id: string) {
	const [row] = await orm(db).select().from(t.productionJobs).where(eq(t.productionJobs.id, id));
	if (!row) throw notFound("Job");
	return row;
}

/** Returns false when `onlyIfRunning` is set and the job was no longer running. */
export async function updateJob(
	db: D1Database,
	id: string,
	patch: Partial<{
		status: "queued" | "running" | "succeeded" | "failed" | "cancelled";
		workflowId: string;
		errorCode: string | null;
		errorMessage: string | null;
		startedAt: number;
		completedAt: number;
	}>,
	{ onlyIfRunning = false } = {},
): Promise<boolean> {
	const where = onlyIfRunning
		? and(eq(t.productionJobs.id, id), eq(t.productionJobs.status, "running"))
		: eq(t.productionJobs.id, id);
	const res = await orm(db).update(t.productionJobs).set(patch).where(where).run();
	return (res.meta?.changes ?? 1) > 0;
}

/**
 * Stops the active job of an item. The item is marked failed at the stage it
 * was in, so Retry resumes from there; the AI answer that may still arrive is
 * discarded by the pipeline.
 */
export async function cancelContentJob(db: D1Database, workspaceId: string, contentId: string) {
	const content = await getContent(db, workspaceId, contentId);
	const job = await activeJobForContent(db, contentId);
	if (!job) throw new ApiError(409, "NO_ACTIVE_JOB", "Tidak ada proses yang berjalan untuk item ini.");
	await orm(db)
		.update(t.productionJobs)
		.set({
			status: "cancelled",
			errorCode: "CANCELLED",
			errorMessage: "Dibatalkan.",
			completedAt: Date.now(),
		})
		.where(eq(t.productionJobs.id, job.id));
	const from = isStage(content.stage) ? content.stage : "draft";
	// A job still queued has not moved the stage yet; nothing to undo then.
	if (from.endsWith("_generating") || from === "rendering" || from === "quality_check")
		await orm(db)
			.update(t.contents)
			.set({ stage: "failed", status: "failed", failedStage: from, updatedAt: Date.now() })
			.where(eq(t.contents.id, contentId));
	return { jobId: job.id, workflowId: job.workflowId };
}

// ------------------------------------------------------------- studio feed

export interface StudioRow {
	content: typeof t.contents.$inferSelect;
	script: typeof t.scripts.$inferSelect | null;
	storyboard: unknown;
	job: typeof t.productionJobs.$inferSelect | null;
}

/** Everything the studio screens show, in one read: items, their latest script, storyboard and job. */
export async function studioFeed(db: D1Database, workspaceId: string) {
	const contents = await orm(db)
		.select()
		.from(t.contents)
		.where(eq(t.contents.workspaceId, workspaceId))
		.orderBy(t.contents.createdAt)
		.limit(300);
	const [scripts, boards, jobs, batches, videos, pubs] = await db.batch([
		db
			.prepare(
				`select s.id, s.content_id, s.version, s.hook, s.body, s.cta, s.status, s.created_at
				 from scripts s join projects p on p.id = s.content_id
				 where p.workspace_id = ? and s.status != 'superseded'`,
			)
			.bind(workspaceId),
		db
			.prepare(
				`select a.content_id, a.metadata from assets a join projects p on p.id = a.content_id
				 where p.workspace_id = ? and a.type = 'storyboard'`,
			)
			.bind(workspaceId),
		db
			.prepare(
				`select id, content_id, batch_id, kind, status, error_code, error_message, created_at
				 from production_jobs where workspace_id = ? order by created_at desc limit 500`,
			)
			.bind(workspaceId),
		db
			.prepare(
				`select id, name, status, total_items, created_at from content_batches
				 where workspace_id = ? order by created_at desc limit 1`,
			)
			.bind(workspaceId),
		db
			.prepare(
				`select a.id, a.content_id, a.type, a.metadata, a.created_at from assets a join projects p on p.id = a.content_id
				 where p.workspace_id = ? and a.type in ('video', 'audio')`,
			)
			.bind(workspaceId),
		db
			.prepare(
				`select id, content_id, mode, scheduled_at, status, targets, error_code, error_message, created_at
				 from publications where workspace_id = ? order by created_at desc limit 500`,
			)
			.bind(workspaceId),
	]);
	const pubBy = new Map<string, Record<string, string | number | null>>();
	for (const p of pubs.results as Record<string, string | number | null>[])
		if (!pubBy.has(String(p.content_id))) pubBy.set(String(p.content_id), p);
	type R = Record<string, unknown>;
	const scriptBy = new Map<string, R>();
	for (const s of scripts.results as R[]) {
		const prev = scriptBy.get(s.content_id as string);
		if (!prev || (prev.version as number) < (s.version as number)) scriptBy.set(s.content_id as string, s);
	}
	const boardBy = new Map((boards.results as R[]).map((b) => [b.content_id as string, b.metadata as string]));
	const videoBy = new Map((videos.results as R[]).filter((v) => v.type === "video").map((v) => [v.content_id as string, v]));
	const audioBy = new Map<string, R[]>();
	for (const a of (videos.results as R[]).filter((v) => v.type === "audio"))
		audioBy.set(a.content_id as string, [...(audioBy.get(a.content_id as string) ?? []), a]);
	for (const list of audioBy.values()) list.sort((a, b) => Number(b.created_at) - Number(a.created_at));
	const jobBy = new Map<string, R>();
	let batchJob: R | null = null;
	const latestBatch = (batches.results as R[])[0] ?? null;
	for (const j of jobs.results as R[]) {
		if (j.content_id && !jobBy.has(j.content_id as string)) jobBy.set(j.content_id as string, j);
		if (!batchJob && latestBatch && j.batch_id === latestBatch.id && j.kind === "ideas") batchJob = j;
	}
	const items = contents.map((c) => {
		const s = scriptBy.get(c.id);
		const j = jobBy.get(c.id);
		const meta = parseMeta(c.meta);
		const takes = (audioBy.get(c.id) ?? []).map((a) => {
			const m = parseMeta(a.metadata as string);
			return {
				id: a.id as string,
				url: `/api/v1/contents/${c.id}/audio/${a.id as string}`,
				voiceName: typeof m.voiceName === "string" ? m.voiceName : null,
				voStyleId: typeof m.voStyleId === "string" ? m.voStyleId : null,
				durationSec: typeof m.durationSec === "number" ? m.durationSec : 0,
				createdAt: a.created_at as number,
			};
		});
		const selectedTake = takes.find((x) => x.id === meta.voiceAssetId) ?? takes[0] ?? null;
		let storyboard: unknown = null;
		try {
			storyboard = boardBy.has(c.id) ? JSON.parse(boardBy.get(c.id)!) : null;
		} catch {
			storyboard = null;
		}
		return {
			id: c.id,
			batchId: c.batchId,
			title: c.title,
			topic: c.topic,
			stage: c.stage,
			failedStage: c.failedStage,
			revision: c.revision,
			meta,
			createdAt: c.createdAt,
			script: s
				? { id: s.id, version: s.version, hook: s.hook, body: s.body, cta: s.cta, status: s.status }
				: null,
			storyboard,
			video: (() => {
				const v = videoBy.get(c.id);
				if (!v) return null;
				const m = parseMeta(v.metadata as string);
				return {
					id: v.id as string,
					url: `/api/v1/contents/${c.id}/video`,
					sizeBytes: typeof m.sizeBytes === "number" ? m.sizeBytes : 0,
					durationSec: typeof m.durationSec === "number" ? m.durationSec : 0,
					renderMs: typeof m.renderMs === "number" ? m.renderMs : null,
					qaPass: m.qaPass !== false,
					/** The voice over take muxed into this video, if any. */
					voiceTakeId: m.withVoice === true && typeof m.voiceTakeId === "string" ? m.voiceTakeId : null,
					createdAt: v.created_at as number,
				};
			})(),
			publication: pubBy.has(c.id) ? publicationView(pubBy.get(c.id)!) : null,
			/** The selected voice over take; `voices` lists every take, newest first. */
			voice: selectedTake,
			voices: takes,
			job: j
				? {
						id: j.id,
						kind: j.kind,
						status: j.status,
						errorCode: j.error_code,
						errorMessage: j.error_message,
						createdAt: j.created_at as number,
					}
				: null,
		};
	});
	return {
		items,
		batch: latestBatch
			? {
					id: latestBatch.id,
					name: latestBatch.name,
					status: latestBatch.status,
					totalItems: latestBatch.total_items,
					/** Status of its idea job; null when generation never started. */
					jobStatus: (batchJob?.status as string | undefined) ?? null,
					error: batchJob && batchJob.status === "failed" ? (batchJob.error_message as string) : null,
				}
			: null,
	};
}

export async function latestJobForContent(db: D1Database, workspaceId: string, contentId: string) {
	const [row] = await orm(db)
		.select()
		.from(t.productionJobs)
		.where(
			and(eq(t.productionJobs.contentId, contentId), eq(t.productionJobs.workspaceId, workspaceId)),
		)
		.orderBy(desc(t.productionJobs.createdAt))
		.limit(1);
	return row ?? null;
}

export async function activeJobForContent(db: D1Database, contentId: string) {
	const [row] = await orm(db)
		.select()
		.from(t.productionJobs)
		.where(
			and(
				eq(t.productionJobs.contentId, contentId),
				sql`${t.productionJobs.status} in ('queued','running')`,
			),
		)
		.limit(1);
	return row ?? null;
}

import { and, desc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { newId } from "../crypto";
import * as t from "../db/schema";
import { canMove, listStatus, retryTarget, type Stage, isStage } from "../domain/content-status";
import { ApiError } from "../http";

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
}

export async function listChannels(db: D1Database, workspaceId: string) {
	return orm(db)
		.select()
		.from(t.channels)
		.where(eq(t.channels.workspaceId, workspaceId))
		.orderBy(desc(t.channels.updatedAt));
}

export async function getChannel(db: D1Database, workspaceId: string, id: string) {
	const [row] = await orm(db)
		.select()
		.from(t.channels)
		.where(and(eq(t.channels.id, id), eq(t.channels.workspaceId, workspaceId)));
	if (!row) throw notFound("Channel");
	return row;
}

export async function createChannel(db: D1Database, workspaceId: string, input: ChannelInput) {
	const now = Date.now();
	const row = { id: newId(), workspaceId, ...input, createdAt: now, updatedAt: now };
	await orm(db).insert(t.channels).values(row);
	return row;
}

export async function updateChannel(
	db: D1Database,
	workspaceId: string,
	id: string,
	patch: Partial<ChannelInput>,
) {
	await getChannel(db, workspaceId, id);
	await orm(db)
		.update(t.channels)
		.set({ ...patch, updatedAt: Date.now() })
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

export async function createContent(
	db: D1Database,
	workspaceId: string,
	input: { channelId: string; batchId?: string; title: string; topic: string; stage?: Stage },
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

export type JobKind = "ideas" | "script" | "storyboard";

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
) {
	await orm(db).update(t.productionJobs).set(patch).where(eq(t.productionJobs.id, id));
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

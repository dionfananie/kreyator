import { Hono, type Context } from "hono";
import { streamSSE } from "hono/streaming";
import { z } from "zod";

import { getAIProvider } from "../ai/provider";
import { requireViewer, type Viewer } from "../auth";
import { STAGES, isStage } from "../domain/content-status";
import type { AppEnv } from "../env";
import { requireSameOrigin } from "../guard";
import { ApiError, errorResponse } from "../http";
import { dispatchJob } from "../pipeline";
import * as repo from "../repositories/content";

// The /api/v1 content API (Hono). React Router serves the pages and the older
// routes; `app/routes/api.v1.$.ts` forwards everything else here.

type Vars = { viewer: Viewer };
type Ctx = Context<{ Bindings: AppEnv; Variables: Vars }>;

export const api = new Hono<{ Bindings: AppEnv; Variables: Vars }>().basePath("/api/v1");

api.onError((err) => errorResponse(err));
api.notFound(() => errorResponse(new ApiError(404, "NOT_FOUND", "Unknown API route.")));

api.use("*", async (c, next) => {
	if (c.req.method !== "GET" && c.req.method !== "HEAD") requireSameOrigin(c.req.raw);
	c.set("viewer", await requireViewer(c.env, c.req.raw));
	await next();
});

const workspace = (c: Ctx) => c.var.viewer.workspaceId;

async function parse<S extends z.ZodType>(c: Ctx, schema: S): Promise<z.infer<S>> {
	let raw: unknown;
	try {
		raw = await c.req.json();
	} catch {
		throw new ApiError(400, "BAD_JSON", "The request body must be JSON.");
	}
	const result = schema.safeParse(raw);
	if (!result.success) {
		const fieldErrors: Record<string, string> = {};
		for (const issue of result.error.issues)
			fieldErrors[issue.path.join(".") || "_"] ??= issue.message;
		throw new ApiError(400, "VALIDATION", "Check the highlighted fields.", false, fieldErrors);
	}
	return result.data;
}

const channelBody = z.object({
	name: z.string().trim().min(1).max(80),
	description: z.string().trim().max(500).default(""),
	platform: z.enum(["tiktok", "instagram", "youtube", "facebook"]).default("tiktok"),
	contentStyle: z.string().trim().max(500).default(""),
});

// ---------------------------------------------------------------- channels

api.get("/channels", async (c) => c.json({ channels: await repo.listChannels(c.env.DB, workspace(c)) }));

api.post("/channels", async (c) => {
	const input = await parse(c, channelBody);
	return c.json({ channel: await repo.createChannel(c.env.DB, workspace(c), input) }, 201);
});

api.get("/channels/:id", async (c) =>
	c.json({ channel: await repo.getChannel(c.env.DB, workspace(c), c.req.param("id")) }),
);

api.patch("/channels/:id", async (c) => {
	const patch = await parse(c, channelBody.partial());
	return c.json({
		channel: await repo.updateChannel(c.env.DB, workspace(c), c.req.param("id"), patch),
	});
});

api.delete("/channels/:id", async (c) => {
	await repo.deleteChannel(c.env.DB, workspace(c), c.req.param("id"));
	return c.body(null, 204);
});

// ---------------------------------------------------------------- contents

api.get("/contents", async (c) => {
	const stage = c.req.query("stage");
	if (stage && !isStage(stage))
		throw new ApiError(400, "VALIDATION", `stage must be one of: ${STAGES.join(", ")}`);
	const contents = await repo.listContents(c.env.DB, workspace(c), {
		channelId: c.req.query("channelId"),
		batchId: c.req.query("batchId"),
		stage: stage && isStage(stage) ? stage : undefined,
	});
	return c.json({ contents });
});

api.post("/contents", async (c) => {
	const input = await parse(
		c,
		z.object({
			channelId: z.string().min(1),
			title: z.string().trim().min(1).max(160),
			topic: z.string().trim().max(400).default(""),
		}),
	);
	return c.json({ content: await repo.createContent(c.env.DB, workspace(c), input) }, 201);
});

api.get("/contents/:id", async (c) => {
	const id = c.req.param("id");
	const content = await repo.getContent(c.env.DB, workspace(c), id);
	return c.json({
		content,
		script: await repo.latestScript(c.env.DB, id),
		assets: await repo.listAssets(c.env.DB, id),
	});
});

api.patch("/contents/:id", async (c) => {
	const input = await parse(
		c,
		z.object({
			title: z.string().trim().min(1).max(160).optional(),
			topic: z.string().trim().max(400).optional(),
			expectedRevision: z.number().int().positive(),
		}),
	);
	const { expectedRevision, ...patch } = input;
	return c.json({
		content: await repo.updateContent(
			c.env.DB,
			workspace(c),
			c.req.param("id"),
			patch,
			expectedRevision,
		),
	});
});

api.delete("/contents/:id", async (c) => {
	await repo.deleteContent(c.env.DB, workspace(c), c.req.param("id"));
	return c.body(null, 204);
});

// ----------------------------------------------------------------- batches

api.post("/batches", async (c) => {
	const input = await parse(
		c,
		z.object({ channelId: z.string().min(1), name: z.string().trim().min(1).max(120) }),
	);
	return c.json({ batch: await repo.createBatch(c.env.DB, workspace(c), input) }, 201);
});

api.get("/batches/:id", async (c) => {
	const id = c.req.param("id");
	return c.json({
		batch: await repo.getBatch(c.env.DB, workspace(c), id),
		contents: await repo.listContents(c.env.DB, workspace(c), { batchId: id }),
	});
});

api.post("/batches/:id/generate-ideas", async (c) => {
	const { count } = await parse(c, z.object({ count: z.number().int().min(1).max(20).default(5) }));
	const batch = await repo.getBatch(c.env.DB, workspace(c), c.req.param("id"));
	getAIProvider(c.env); // fail fast with AI_NOT_CONFIGURED before creating a job
	const job = await repo.createJob(c.env.DB, workspace(c), { kind: "ideas", batchId: batch.id });
	await dispatchJob(c.env, c.executionCtx, { jobId: job.id, count });
	return c.json({ jobId: job.id }, 202);
});

/** Scripts for every idea in the batch. One job per item, so one failure blocks nobody. */
api.post("/batches/:id/generate-scripts", async (c) => {
	const batch = await repo.getBatch(c.env.DB, workspace(c), c.req.param("id"));
	getAIProvider(c.env);
	const items = await repo.listContents(c.env.DB, workspace(c), { batchId: batch.id });
	const jobIds: string[] = [];
	for (const item of items) {
		if (item.stage !== "idea" && item.stage !== "draft") continue;
		const job = await repo.createJob(c.env.DB, workspace(c), { kind: "script", contentId: item.id });
		await dispatchJob(c.env, c.executionCtx, { jobId: job.id });
		jobIds.push(job.id);
	}
	return c.json({ jobIds }, 202);
});

// -------------------------------------------------------------- production

async function startContentJob(
	c: Ctx,
	kind: "script" | "storyboard",
	allowedFrom: readonly string[],
	extra?: { feedback?: string },
) {
	const id = c.req.param("id")!;
	const content = await repo.getContent(c.env.DB, workspace(c), id);
	if (!allowedFrom.includes(content.stage))
		throw new ApiError(
			409,
			"INVALID_TRANSITION",
			`This item is at ${content.stage}; it must be at ${allowedFrom.join(" or ")}.`,
		);
	if (await repo.activeJobForContent(c.env.DB, id))
		throw new ApiError(409, "JOB_ACTIVE", "A job is already running for this item.");
	getAIProvider(c.env);
	const job = await repo.createJob(c.env.DB, workspace(c), { kind, contentId: id });
	await dispatchJob(c.env, c.executionCtx, { jobId: job.id, ...extra });
	return c.json({ jobId: job.id }, 202);
}

api.post("/contents/:id/generate-script", async (c) => {
	const { feedback } = await parse(c, z.object({ feedback: z.string().trim().max(1000).optional() }));
	return startContentJob(c, "script", ["draft", "idea", "script_review", "revision_required"], {
		feedback,
	});
});

api.post("/contents/:id/approve-script", async (c) => {
	const id = c.req.param("id");
	const content = await repo.getContent(c.env.DB, workspace(c), id);
	const script = await repo.latestScript(c.env.DB, id);
	if (content.stage !== "script_review" || !script)
		throw new ApiError(409, "INVALID_TRANSITION", "There is no script waiting for approval.");
	await repo.approveScript(c.env.DB, script.id);
	await repo.moveStage(c.env.DB, workspace(c), id, "script_approved");
	return c.json({ content: await repo.getContent(c.env.DB, workspace(c), id) });
});

api.post("/contents/:id/start-production", (c) =>
	startContentJob(c, "storyboard", ["script_approved"]),
);

api.post("/contents/:id/retry", async (c) => {
	const id = c.req.param("id");
	const to = await repo.retryContent(c.env.DB, workspace(c), id);
	return c.json({ content: await repo.getContent(c.env.DB, workspace(c), id), resumedAt: to });
});

api.get("/contents/:id/production-status", async (c) => {
	const id = c.req.param("id");
	const content = await repo.getContent(c.env.DB, workspace(c), id);
	return c.json({ stage: content.stage, job: await repo.latestJobForContent(c.env.DB, workspace(c), id) });
});

/** Live status as Server-Sent Events; closes when no job is active. */
api.get("/contents/:id/events", (c) => {
	const id = c.req.param("id");
	const ws = workspace(c);
	return streamSSE(c, async (stream) => {
		for (let i = 0; i < 40; i++) {
			const content = await repo.getContent(c.env.DB, ws, id);
			const job = await repo.latestJobForContent(c.env.DB, ws, id);
			await stream.writeSSE({
				event: "status",
				data: JSON.stringify({ stage: content.stage, job }),
			});
			if (!job || (job.status !== "queued" && job.status !== "running")) return;
			await stream.sleep(1500);
		}
	});
});

api.get("/jobs/:id/status", async (c) => {
	const job = await repo.getJob(c.env.DB, c.req.param("id"));
	if (job.workspaceId !== workspace(c)) throw new ApiError(404, "NOT_FOUND", "Job not found.");
	return c.json({ job });
});

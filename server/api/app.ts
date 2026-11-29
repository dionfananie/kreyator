import { Hono, type Context } from "hono";
import { streamSSE } from "hono/streaming";
import { z } from "zod";

import { selectAIProvider } from "../ai/provider";
import { requireViewer, type Viewer } from "../auth";
import { isConnectorId } from "../connectors";
import * as connectors from "../repositories/connectors";
import { STAGES, isStage } from "../domain/content-status";
import type { AppEnv } from "../env";
import { requireSameOrigin } from "../guard";
import { ApiError, errorResponse } from "../http";
import { OAUTH_PROVIDERS, finishOAuth, startOAuth } from "../oauth";
import { indonesianVoices, listVoices } from "../providers/elevenlabs";
import { generateCaption } from "../ai/tasks";
import { channelKnowledgeSchema } from "../ai/knowledge";
import {
	LOOKS,
	assembleSkill,
	deleteTemplate,
	filesFromUpload,
	getTemplateRow,
	insertTemplate,
	listTemplates,
	skillsFromGithub,
	updateTemplate,
} from "../templates";
import { advance, newJob } from "../automation";
import { afterJobEnded, dispatchJob } from "../pipeline";
import {
	createPublication,
	publishAccounts,
	publishBody,
	refreshPublication,
} from "../publish";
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

async function parse<S extends z.ZodType>(
	c: Ctx,
	schema: S,
	{ bodyOptional = false } = {},
): Promise<z.infer<S>> {
	let raw: unknown = {};
	const text = await c.req.text();
	if (text.trim() || !bodyOptional) {
		try {
			raw = JSON.parse(text);
		} catch {
			throw new ApiError(400, "BAD_JSON", "The request body must be JSON.");
		}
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

// -------------------------------------------------------------- connectors

function connectorId(c: Ctx) {
	const id = c.req.param("provider");
	if (!isConnectorId(id)) throw new ApiError(404, "UNKNOWN_PROVIDER", "Connector tidak dikenal.");
	return id;
}

api.get("/connectors", async (c) =>
	c.json(await connectors.listConnectors(c.env, c.var.viewer.user.id)),
);

/** Product connectors take no body; Tebar takes the user's own key. */
api.post("/connectors/:provider/connect", async (c) => {
	const id = connectorId(c);
	const userId = c.var.viewer.user.id;
	const { key } = await parse(c, z.object({ key: z.string().trim().min(8).max(300).optional() }), {
		bodyOptional: true,
	});
	if (key) await connectors.connectWithKey(c.env, userId, id, key);
	else await connectors.connectProduct(c.env, userId, id);
	return c.json(await connectors.listConnectors(c.env, userId));
});

/** OAuth step 1: send the browser to the provider's own sign-in page. */
api.get("/connectors/:provider/oauth/start", async (c) => {
	const id = connectorId(c);
	if (!OAUTH_PROVIDERS.includes(id)) throw new ApiError(404, "UNKNOWN_PROVIDER", "Connector ini tidak mendukung OAuth.");
	const url = await startOAuth(c.env, c.var.viewer.user.id, id, new URL(c.req.url).origin);
	return c.redirect(url, 302);
});

/** OAuth step 2: the provider sends the browser back here with a code. */
api.get("/connectors/:provider/oauth/callback", async (c) => {
	const id = connectorId(c);
	const back = (params: Record<string, string>) =>
		c.redirect(`/settings?${new URLSearchParams({ tab: "connector", oauth: id, ...params })}`, 302);
	const denied = c.req.query("error");
	if (denied) return back({ error: c.req.query("error_description") || "Login dibatalkan." });
	const code = c.req.query("code");
	const state = c.req.query("state");
	if (!code || !state) return back({ error: "Jawaban login tidak lengkap. Coba lagi." });
	try {
		await finishOAuth(c.env, c.var.viewer.user.id, id, code, state);
	} catch (err) {
		return back({ error: err instanceof ApiError ? err.message : "Login gagal. Coba lagi." });
	}
	const check = await connectors.markOAuthConnected(c.env, c.var.viewer.user.id, id);
	return check.ok ? back({ ok: "1" }) : back({ error: check.message });
});

api.post("/connectors/:provider/test", async (c) => {
	const message = await connectors.testConnector(c.env, c.var.viewer.user.id, connectorId(c));
	return c.json({ message });
});

api.post("/connectors/:provider/disconnect", async (c) => {
	await connectors.disconnect(c.env, c.var.viewer.user.id, connectorId(c));
	return c.json(await connectors.listConnectors(c.env, c.var.viewer.user.id));
});

const channelBody = z.object({
	name: z.string().trim().min(1).max(80),
	description: z.string().trim().max(500).default(""),
	platform: z.enum(["tiktok", "instagram", "youtube", "facebook"]).default("tiktok"),
	contentStyle: z.string().trim().max(500).default(""),
	/** The creator's notes the AI gets with every step for this channel. */
	knowledge: channelKnowledgeSchema.optional(),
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

// --------------------------------------------------------------- templates

const MAX_TEMPLATES = 30;
const MAX_EXAMPLE_BYTES = 60 * 1024 * 1024;
const lookSchema = z.enum(LOOKS as [string, ...string[]]);

async function roomForTemplates(c: Ctx, adding: number) {
	const n = (await listTemplates(c.env.DB, workspace(c))).length;
	if (n + adding > MAX_TEMPLATES)
		throw new ApiError(409, "TOO_MANY_TEMPLATES", `Maksimal ${MAX_TEMPLATES} template. Hapus yang tidak dipakai dulu.`);
}

async function saveExample(c: Ctx, templateId: string, bytes: ArrayBuffer) {
	if (!c.env.MEDIA) throw new ApiError(503, "STORAGE_NOT_CONFIGURED", "Penyimpanan video belum disiapkan di server.");
	if (bytes.byteLength > MAX_EXAMPLE_BYTES) throw new ApiError(413, "TOO_LARGE", "Contoh video maksimal 60 MB.");
	const head = new Uint8Array(bytes.slice(0, 12));
	if (new TextDecoder().decode(head.slice(4, 8)) !== "ftyp")
		throw new ApiError(400, "NOT_MP4", "Contoh video harus file MP4.");
	const key = `templates/${workspace(c)}/${templateId}.mp4`;
	await c.env.MEDIA.put(key, bytes, { httpMetadata: { contentType: "video/mp4" } });
	return updateTemplate(c.env.DB, workspace(c), templateId, { exampleKey: key });
}

/** The user's own video templates (built-in ones live in the app). */
api.get("/templates", async (c) => c.json({ custom: await listTemplates(c.env.DB, workspace(c)) }));

/**
 * A template from uploaded skill files (multipart): `files` = SKILL.md, .md/.txt
 * files or a .zip; optional `name`, `description`, `look`, and `example` (MP4).
 */
api.post("/templates/upload", async (c) => {
	await roomForTemplates(c, 1);
	const form = await c.req.parseBody({ all: true }).catch(() => {
		throw new ApiError(400, "BAD_FORM", "Kirim file skill sebagai form upload.");
	});
	const list = ([] as unknown[]).concat(form.files ?? []).filter((f): f is File => f instanceof File && f.size > 0);
	if (!list.length) throw new ApiError(400, "NO_FILES", "Pilih file skill: SKILL.md, file .md/.txt, atau .zip.");
	if (list.length > 20) throw new ApiError(400, "TOO_MANY_FILES", "Maksimal 20 file sekali unggah.");
	const uploads = await Promise.all(list.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
	const parsed = assembleSkill(filesFromUpload(uploads));
	const str = (k: string, max: number) => (typeof form[k] === "string" ? (form[k] as string).trim().slice(0, max) : "");
	const look = lookSchema.safeParse(str("look", 20)).success ? (str("look", 20) as (typeof LOOKS)[number]) : parsed.look;
	let tpl = await insertTemplate(c.env.DB, workspace(c), {
		name: str("name", 80) || parsed.name || list[0].name.replace(/\.(md|txt|zip)$/i, ""),
		description: str("description", 300) || (parsed.description ?? "").slice(0, 300),
		look,
		skill: parsed.skill,
		source: "upload",
		files: parsed.files,
	});
	const example = form.example;
	if (example instanceof File && example.size > 0) tpl = await saveExample(c, tpl.id, await example.arrayBuffer());
	return c.json({ template: tpl }, 201);
});

/** Templates from a public GitHub repo: one per folder with a SKILL.md (max 10). */
api.post("/templates/github", async (c) => {
	const body = await parse(c, z.object({ url: z.string().trim().min(1).max(500), look: lookSchema.optional() }));
	const skills = await skillsFromGithub(c.env, body.url);
	await roomForTemplates(c, skills.length);
	const created = [];
	for (const s of skills)
		created.push(
			await insertTemplate(c.env.DB, workspace(c), {
				name: (s.name ?? "Template GitHub").slice(0, 80),
				description: (s.description ?? "").slice(0, 300),
				look: (body.look as (typeof LOOKS)[number] | undefined) ?? s.look,
				skill: s.skill,
				source: "github",
				sourceUrl: s.sourceUrl,
				files: s.files,
			}),
		);
	return c.json({ templates: created }, 201);
});

api.patch("/templates/:id", async (c) => {
	const body = await parse(
		c,
		z.object({
			name: z.string().trim().min(1).max(80).optional(),
			description: z.string().trim().max(300).optional(),
			look: lookSchema.optional(),
		}),
	);
	return c.json({
		template: await updateTemplate(c.env.DB, workspace(c), c.req.param("id"), {
			...body,
			look: body.look as (typeof LOOKS)[number] | undefined,
		}),
	});
});

/** Sets the template's example video (raw MP4 body). */
api.put("/templates/:id/example", async (c) => {
	await getTemplateRow(c.env.DB, workspace(c), c.req.param("id"));
	return c.json({ template: await saveExample(c, c.req.param("id"), await c.req.arrayBuffer()) });
});

api.get("/templates/:id/example", async (c) => {
	const row = await getTemplateRow(c.env.DB, workspace(c), c.req.param("id"));
	if (!row.example_key) throw new ApiError(404, "NOT_FOUND", "Template ini belum punya contoh video.");
	return serveMedia(c, row.example_key, "video/mp4");
});

api.delete("/templates/:id", async (c) => {
	await deleteTemplate(c.env, workspace(c), c.req.param("id"));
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

/** Without a channelId the batch goes to the workspace's first channel (created if needed). */
api.post("/batches", async (c) => {
	const input = await parse(
		c,
		z.object({
			channelId: z.string().min(1).optional(),
			name: z.string().trim().min(1).max(120),
		}),
	);
	const channelId =
		input.channelId ?? (await repo.ensureDefaultChannel(c.env.DB, workspace(c))).id;
	return c.json(
		{ batch: await repo.createBatch(c.env.DB, workspace(c), { channelId, name: input.name }) },
		201,
	);
});

api.get("/batches/:id", async (c) => {
	const id = c.req.param("id");
	return c.json({
		batch: await repo.getBatch(c.env.DB, workspace(c), id),
		contents: await repo.listContents(c.env.DB, workspace(c), { batchId: id }),
	});
});

api.post("/batches/:id/generate-ideas", async (c) => {
	const batch = await repo.getBatch(c.env.DB, workspace(c), c.req.param("id"));
	const { count, ...brief } = await parse(
		c,
		z.object({
			count: z.number().int().min(1).max(50).default(5),
			topic: z.string().trim().max(200).optional(),
			platform: z.string().trim().max(40).optional(),
			goal: z.string().trim().max(60).optional(),
			contextInstruction: z.string().trim().max(1500).optional(),
			styleId: z.string().trim().max(80).optional(),
			voStyleId: z.string().trim().max(80).optional(),
		}),
		{ bodyOptional: true },
	);
	await selectAIProvider(c.env, c.var.viewer.user.id); // fail fast before creating a job
	const job = await repo.createJob(c.env.DB, workspace(c), { kind: "ideas", batchId: batch.id });
	await dispatchJob(c.env, c.executionCtx, {
		jobId: job.id,
		count,
		brief: { ...brief, topic: brief.topic || batch.name },
	});
	return c.json({ jobId: job.id }, 202);
});

/** Scripts for every idea in the batch. One job per item, so one failure blocks nobody. */
api.post("/batches/:id/generate-scripts", async (c) => {
	const batch = await repo.getBatch(c.env.DB, workspace(c), c.req.param("id"));
	await selectAIProvider(c.env, c.var.viewer.user.id);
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

// ------------------------------------------------------------------ studio

/** One read for the studio screens: every item with its script, storyboard and latest job. */
api.get("/studio", async (c) => c.json(await repo.studioFeed(c.env.DB, workspace(c))));

/** Studio settings of one item (styles, VO, publish options, queue flag). Merged key by key. */
api.patch("/contents/:id/meta", async (c) => {
	const patch = await parse(c, z.record(z.string().max(40), z.unknown()));
	if (Object.keys(patch).length > 30)
		throw new ApiError(400, "VALIDATION", "Terlalu banyak kunci dalam satu perubahan.");
	const content = await repo.mergeMeta(c.env.DB, workspace(c), c.req.param("id"), patch);
	return c.json({ meta: repo.parseMeta(content.meta) });
});

api.post("/contents/:id/cancel", async (c) => {
	const { jobId, workflowId } = await repo.cancelContentJob(c.env.DB, workspace(c), c.req.param("id"));
	// Stop means stop: the item no longer continues on its own.
	await repo.mergeMeta(c.env.DB, workspace(c), c.req.param("id"), { autoRun: false, automationNote: "Dihentikan." });
	if (workflowId && c.env.CONTENT_WORKFLOW) {
		try {
			await (await c.env.CONTENT_WORKFLOW.get(workflowId)).terminate();
		} catch {
			// already finished; the pipeline discards a late answer anyway
		}
	}
	// A terminated workflow never reaches its "start-next" step, so move the queue here.
	await afterJobEnded(c.env, c.executionCtx, jobId);
	return c.json({ ok: true });
});

// -------------------------------------------------------------- production

async function startContentJob(
	c: Ctx,
	kind: "script" | "storyboard" | "voice" | "render",
	allowedFrom: readonly string[],
	extra?: { feedback?: string },
) {
	if (kind === "render") {
		// Fail fast, before a job exists, when the server cannot render or store video.
		if (!c.env.MEDIA)
			throw new ApiError(503, "STORAGE_NOT_CONFIGURED", "Penyimpanan video belum disiapkan di server.");
		if (!c.env.RENDER && !c.env.RENDER_URL)
			throw new ApiError(503, "RENDER_NOT_CONFIGURED", "Layanan render belum disiapkan di server.");
	}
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
	if (kind !== "render" && kind !== "voice") await selectAIProvider(c.env, c.var.viewer.user.id);
	const job = await repo.createJob(c.env.DB, workspace(c), { kind, contentId: id });
	await dispatchJob(c.env, c.executionCtx, { jobId: job.id, ...extra });
	return c.json({ jobId: job.id }, 202);
}

api.post("/contents/:id/generate-script", async (c) => {
	await repo.getContent(c.env.DB, workspace(c), c.req.param("id"));
	const { feedback } = await parse(
		c,
		z.object({ feedback: z.string().trim().max(1000).optional() }),
		{ bodyOptional: true },
	);
	// From a later stage this reopens the script: the item returns to review, its video stays until re-rendered.
	await repo.mergeMeta(c.env.DB, workspace(c), c.req.param("id"), { autoRun: false, automationNote: null });
	return startContentJob(c, "script", SCRIPT_EDITABLE, { feedback });
});

/** Stages where the script can be edited or rewritten (no job running). */
const SCRIPT_EDITABLE = [
	"draft",
	"idea",
	"script_review",
	"script_approved",
	"asset_generating",
	"voice_ready",
	"revision_required",
	"completed",
];

/**
 * Saves the user's own edit of the script as a new version waiting for review.
 * A finished item goes back to script review; storyboard, voice over and video
 * are made again after approval.
 */
api.put("/contents/:id/script", async (c) => {
	const id = c.req.param("id");
	const ws = workspace(c);
	const body = await parse(
		c,
		z.object({
			hook: z.string().trim().min(1, "Hook wajib diisi.").max(300),
			body: z.string().trim().min(1, "Isi naskah wajib diisi.").max(4000),
			cta: z.string().trim().min(1, "CTA wajib diisi.").max(300),
		}),
	);
	const content = await repo.getContent(c.env.DB, ws, id);
	if (await repo.activeJobForContent(c.env.DB, id))
		throw new ApiError(409, "JOB_ACTIVE", "Item ini sedang diproses. Tunggu sampai selesai.");
	if (!(await repo.latestScript(c.env.DB, id))) throw new ApiError(409, "NO_SCRIPT", "Belum ada naskah untuk diedit.");
	if (!SCRIPT_EDITABLE.includes(content.stage))
		throw new ApiError(409, "INVALID_TRANSITION", "Naskah tidak bisa diedit di tahap ini.");
	const script = await repo.saveScript(c.env.DB, id, body);
	if (content.stage !== "script_review") await repo.moveStage(c.env.DB, ws, id, "script_review");
	await repo.mergeMeta(c.env.DB, ws, id, { autoRun: false, automationNote: null, approved: false });
	return c.json({ script, content: await repo.getContent(c.env.DB, ws, id) });
});

api.post("/contents/:id/approve-script", async (c) => {
	const id = c.req.param("id");
	const content = await repo.getContent(c.env.DB, workspace(c), id);
	const script = await repo.latestScript(c.env.DB, id);
	if (content.stage !== "script_review" || !script)
		throw new ApiError(409, "INVALID_TRANSITION", "There is no script waiting for approval.");
	await repo.approveScript(c.env.DB, script.id);
	await repo.moveStage(c.env.DB, workspace(c), id, "script_approved");
	// An item running on its own was only waiting for this approval: let it continue.
	if (repo.parseMeta(content.meta).autoRun === true)
		await advance(c.env, workspace(c), id, async (kind, extra) => {
			const job = await newJob(c.env, workspace(c), id, kind, extra ?? {});
			await dispatchJob(c.env, c.executionCtx, { jobId: job.id, ...(extra ?? {}) });
		}, { auto: true });
	return c.json({ content: await repo.getContent(c.env.DB, workspace(c), id) });
});

api.post("/contents/:id/start-production", (c) =>
	startContentJob(c, "storyboard", ["script_approved"]),
);

// ------------------------------------------------------------------ voices

/** The voices of the user's own ElevenLabs account (409 NOT_CONNECTED when not linked). */
api.get("/voices", async (c) => {
	const userId = c.var.viewer.user.id;
	const token = await connectors.keyFor(c.env, userId, "elevenlabs");
	const kind = (await connectors.linkKind(c.env, userId, "elevenlabs")) ?? "key";
	const all = await listVoices(c.env, { token, kind });
	// Only voices fit for Indonesian narration (Indonesian, or the user's own).
	return c.json({ ...all, voices: indonesianVoices(all.voices), total: all.voices.length });
});

/** Starts a new voice over take (the item's chosen voice and style). Keeps the stage of a finished video. */
api.post("/contents/:id/voice", async (c) => {
	if (!c.env.MEDIA) throw new ApiError(503, "STORAGE_NOT_CONFIGURED", "Penyimpanan audio belum disiapkan di server.");
	const id = c.req.param("id");
	await repo.getContent(c.env.DB, workspace(c), id); // 404 for someone else's item
	await connectors.keyFor(c.env, c.var.viewer.user.id, "elevenlabs"); // 409 when ElevenLabs is not linked
	await repo.mergeMeta(c.env.DB, workspace(c), id, { autoRun: false, automationNote: null });
	return startContentJob(c, "voice", ["asset_generating", "voice_ready", "completed", "revision_required"]);
});

/** Every voice over take of an item, newest first, with the selected one. */
api.get("/contents/:id/voices", async (c) => {
	const id = c.req.param("id");
	const content = await repo.getContent(c.env.DB, workspace(c), id);
	const meta = repo.parseMeta(content.meta);
	const takes = await repo.listVoiceTakes(c.env.DB, id);
	const selected = takes.find((x) => x.id === meta.voiceAssetId) ?? takes[0];
	return c.json({
		takes: takes.map((x) => {
			const m = repo.parseMeta(x.metadata);
			return {
				id: x.id,
				url: `/api/v1/contents/${id}/audio/${x.id}`,
				voiceName: m.voiceName ?? null,
				voStyleId: m.voStyleId ?? null,
				durationSec: m.durationSec ?? 0,
				createdAt: x.createdAt,
				selected: x.id === selected?.id,
			};
		}),
	});
});

/** Picks the take the next render uses. */
api.post("/contents/:id/voices/:takeId/select", async (c) => {
	const id = c.req.param("id");
	await repo.getContent(c.env.DB, workspace(c), id);
	const take = (await repo.listVoiceTakes(c.env.DB, id)).find((x) => x.id === c.req.param("takeId"));
	if (!take) throw new ApiError(404, "NOT_FOUND", "Voice over ini tidak ada.");
	await repo.mergeMeta(c.env.DB, workspace(c), id, { voiceAssetId: take.id });
	return c.json({ selected: take.id });
});

/** One voice over take as MP3, with Range support. */
api.get("/contents/:id/audio/:takeId", async (c) => {
	const id = c.req.param("id");
	await repo.getContent(c.env.DB, workspace(c), id);
	const take = (await repo.listVoiceTakes(c.env.DB, id)).find((x) => x.id === c.req.param("takeId"));
	if (!take?.storageKey) throw new ApiError(404, "NOT_FOUND", "Voice over ini tidak ada.");
	return serveMedia(c, take.storageKey, "audio/mpeg");
});

/** A fresh caption and hashtags from the connected AI, saved into the item's publish kit. */
api.post("/contents/:id/caption", async (c) => {
	const id = c.req.param("id");
	const ws = workspace(c);
	const { instruction } = await parse(c, z.object({ instruction: z.string().max(500).optional() }), { bodyOptional: true });
	const content = await repo.getContent(c.env.DB, ws, id);
	const ai = await selectAIProvider(c.env, c.var.viewer.user.id);
	const channel = await repo.getChannel(c.env.DB, ws, content.channelId!);
	const script = await repo.latestScript(c.env.DB, id);
	const meta = repo.parseMeta(content.meta);
	const kit = (meta.publishKit as Record<string, unknown> | undefined) ?? {};
	const out = await generateCaption(
		ai,
		{
			name: channel.name,
			description: channel.description ?? "",
			platform: channel.platform ?? "",
			contentStyle: channel.contentStyle ?? "",
			knowledge: channel.knowledge,
		},
		{
			title: content.title,
			hook: script?.hook,
			body: script?.body,
			cta: script?.cta,
			current: typeof kit.captionCopy === "string" ? kit.captionCopy : typeof meta.caption === "string" ? meta.caption : undefined,
			instruction,
		},
	);
	const publishKit = { ...kit, captionCopy: out.caption, hashtags: out.hashtags };
	await repo.mergeMeta(c.env.DB, ws, id, { publishKit });
	return c.json(out);
});

// ----------------------------------------------------------------- publish

/** The user's Tebar accounts that can take a video, with TikTok privacy choices. */
api.get("/publish/accounts", async (c) =>
	c.json({ accounts: await publishAccounts(c.env, c.var.viewer.user.id) }),
);

/** Uploads the MP4 to Tebar and posts it to the chosen accounts, now or scheduled. */
api.post("/contents/:id/publish", async (c) => {
	const id = c.req.param("id");
	const body = await parse(c, publishBody);
	if (await repo.activeJobForContent(c.env.DB, id))
		throw new ApiError(409, "JOB_ACTIVE", "Item ini sedang diproses. Tunggu sampai selesai.");
	const publicationId = await createPublication(c.env, workspace(c), id, body);
	const job = await repo.createJob(c.env.DB, workspace(c), { kind: "publish", contentId: id });
	await dispatchJob(c.env, c.executionCtx, { jobId: job.id, publicationId });
	return c.json({ publicationId, jobId: job.id }, 202);
});

/** Reads the post back from Tebar (per-account status, links, errors). */
api.post("/publications/:id/refresh", async (c) =>
	c.json({ publication: await refreshPublication(c.env, workspace(c), c.req.param("id")) }),
);

/**
 * Runs the item's next step (server/automation.ts decides which). With
 * auto=true the item keeps going on its own after each step; approve=true is
 * the user's explicit approval of a waiting script.
 */
api.post("/contents/:id/advance", async (c) => {
	const id = c.req.param("id");
	const ws = workspace(c);
	await repo.getContent(c.env.DB, ws, id);
	const { auto, approve } = await parse(
		c,
		z.object({ auto: z.boolean().default(false), approve: z.boolean().default(false) }),
		{ bodyOptional: true },
	);
	if (auto) await repo.mergeMeta(c.env.DB, ws, id, { autoRun: true, automationNote: null });
	const result = await advance(c.env, ws, id, async (kind, extra) => {
		if (kind !== "publish" && kind !== "render" && kind !== "voice") await selectAIProvider(c.env, c.var.viewer.user.id);
		const job = await newJob(c.env, ws, id, kind, extra ?? {});
		await dispatchJob(c.env, c.executionCtx, { jobId: job.id, ...(extra ?? {}) });
	}, { auto, approve });
	if ("stopped" in result && auto && result.stopped !== "active" && result.stopped !== "needs_approval")
		await repo.mergeMeta(c.env.DB, ws, id, { autoRun: false, automationNote: result.note });
	if ("started" in result && result.started === "publish")
		await repo.mergeMeta(c.env.DB, ws, id, { autoRun: false, automationNote: null });
	return c.json(result, "started" in result ? 202 : 200);
});

/** MP4 from the storyboard, with the voice over when there is one. Re-render is allowed. */
api.post("/contents/:id/render", (c) =>
	startContentJob(c, "render", ["asset_generating", "voice_ready", "completed", "revision_required"]),
);

/** Streams an R2 object with Range support so the browser can seek. */
async function serveMedia(c: Ctx, storageKey: string, contentType: string, download?: string) {
	if (!c.env.MEDIA) throw new ApiError(404, "NOT_FOUND", "Media belum ada.");
	const head = await c.env.MEDIA.head(storageKey);
	if (!head) throw new ApiError(404, "NOT_FOUND", "Media belum ada.");
	const size = head.size;
	const m = /^bytes=(\d*)-(\d*)$/.exec(c.req.header("Range") ?? "");
	const headers: Record<string, string> = {
		"Content-Type": contentType,
		"Accept-Ranges": "bytes",
		"Cache-Control": "private, max-age=3600",
		...(download ? { "Content-Disposition": `attachment; filename="${download}"` } : {}),
	};
	if (m && (m[1] || m[2])) {
		const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
		const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
		if (start >= size || start > end)
			return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
		const obj = await c.env.MEDIA.get(storageKey, { range: { offset: start, length: end - start + 1 } });
		if (!obj) throw new ApiError(404, "NOT_FOUND", "Media belum ada.");
		return new Response(obj.body, {
			status: 206,
			headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) },
		});
	}
	const obj = await c.env.MEDIA.get(storageKey);
	if (!obj) throw new ApiError(404, "NOT_FOUND", "Media belum ada.");
	return new Response(obj.body, { headers: { ...headers, "Content-Length": String(size) } });
}

/** The rendered MP4 from R2. */
api.get("/contents/:id/video", async (c) => {
	const asset = await repo.getVideoAsset(c.env.DB, workspace(c), c.req.param("id"));
	if (!asset?.storageKey || !c.env.MEDIA) throw new ApiError(404, "NOT_FOUND", "Video belum ada.");
	return serveMedia(c, asset.storageKey, "video/mp4", c.req.query("download") ? `kreyator-${asset.contentId}.mp4` : undefined);
});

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

import { getAIProvider } from "./ai/provider";
import {
	generateIdeas,
	generateScript,
	generateStoryboard,
	type ChannelBrief,
} from "./ai/tasks";
import type { AppEnv, JobParams } from "./env";
import { ApiError } from "./http";
import {
	createContent,
	failContent,
	getBatch,
	getChannel,
	getContent,
	getJob,
	latestScript,
	moveStage,
	saveScript,
	saveStoryboard,
	setBatchStatus,
	updateJob,
} from "./repositories/content";

// One function per job kind. The Workflow calls `runJob` inside a durable step
// (so it retries); `npm run dev` has no Workflows binding and calls it directly.
// Business rules live here, not in prompts: the AI only returns text.

const brief = (c: {
	name: string;
	description: string;
	platform: string;
	contentStyle: string;
}): ChannelBrief => c;

export async function runJob(env: AppEnv, params: JobParams): Promise<void> {
	const db = env.DB;
	const job = await getJob(db, params.jobId);
	if (job.status !== "queued" && job.status !== "running") return;
	await updateJob(db, job.id, { status: "running", startedAt: Date.now() });
	try {
		if (job.kind === "ideas") await runIdeas(env, job.workspaceId, job.batchId!, params);
		else if (job.kind === "script") await runScript(env, job.workspaceId, job.contentId!, params);
		else await runStoryboard(env, job.workspaceId, job.contentId!);
		await updateJob(db, job.id, { status: "succeeded", completedAt: Date.now() });
	} catch (err) {
		const code = err instanceof ApiError ? err.code : "INTERNAL";
		const message = err instanceof ApiError ? err.message : "The job failed unexpectedly.";
		await updateJob(db, job.id, {
			status: "failed",
			errorCode: code,
			errorMessage: message,
			completedAt: Date.now(),
		});
		if (job.batchId) await setBatchStatus(db, job.batchId, "failed");
		if (job.contentId) await failContent(db, job.workspaceId, job.contentId);
		// A failed item waits for the user's Retry; the Workflow step only
		// re-runs after a crash, when the job is still "running".
		if (!(err instanceof ApiError)) console.error(err);
	}
}

async function runIdeas(env: AppEnv, workspaceId: string, batchId: string, params: JobParams) {
	const batch = await getBatch(env.DB, workspaceId, batchId);
	const channel = await getChannel(env.DB, workspaceId, batch.channelId);
	await setBatchStatus(env.DB, batchId, "generating");
	const ideas = await generateIdeas(
		getAIProvider(env),
		brief(channel),
		params.count ?? 5,
		batch.name,
	);
	for (const idea of ideas)
		await createContent(env.DB, workspaceId, {
			channelId: channel.id,
			batchId,
			title: idea.title,
			topic: idea.topic,
			stage: "idea",
		});
	await setBatchStatus(env.DB, batchId, "ready");
}

async function runScript(env: AppEnv, workspaceId: string, contentId: string, params: JobParams) {
	const content = await getContent(env.DB, workspaceId, contentId);
	const channel = await getChannel(env.DB, workspaceId, content.channelId!);
	await moveStage(env.DB, workspaceId, contentId, "script_generating");
	const script = await generateScript(
		getAIProvider(env),
		brief(channel),
		content,
		params.feedback,
	);
	await saveScript(env.DB, contentId, script);
	await moveStage(env.DB, workspaceId, contentId, "script_review");
}

async function runStoryboard(env: AppEnv, workspaceId: string, contentId: string) {
	const content = await getContent(env.DB, workspaceId, contentId);
	const channel = await getChannel(env.DB, workspaceId, content.channelId!);
	const script = await latestScript(env.DB, contentId);
	if (!script || script.status !== "approved")
		throw new ApiError(409, "SCRIPT_NOT_APPROVED", "Approve the script first.");
	await moveStage(env.DB, workspaceId, contentId, "storyboard_generating");
	const storyboard = await generateStoryboard(getAIProvider(env), brief(channel), script);
	await saveStoryboard(env.DB, contentId, storyboard);
	// Media stages (assets, voice, render) need providers that arrive in later
	// phases; the item waits at `asset_generating` until then.
	await moveStage(env.DB, workspaceId, contentId, "asset_generating");
}

/** Starts a job on the Workflow when bound, else runs it in the background. */
export async function dispatchJob(env: AppEnv, ctx: { waitUntil(promise: Promise<unknown>): void }, params: JobParams) {
	if (env.CONTENT_WORKFLOW) {
		const instance = await env.CONTENT_WORKFLOW.create({ id: params.jobId, params });
		await updateJob(env.DB, params.jobId, { workflowId: instance.id });
		return;
	}
	ctx.waitUntil(runJob(env, params).catch((err) => console.error(err)));
}

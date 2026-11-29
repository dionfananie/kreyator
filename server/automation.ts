import type { ProjectDefaults } from "../app/features/settings/model";
import type { AppEnv } from "./env";
import { ApiError } from "./http";
import { createPublication, type PublishBody } from "./publish";
import { listAccounts } from "./providers/tebar";
import { keyFor } from "./repositories/connectors";
import {
	activeJobForContent,
	approveScript,
	createJob,
	getAsset,
	getContent,
	latestScript,
	mergeMeta,
	moveStage,
	parseMeta,
	retryContent,
	type JobKind,
} from "./repositories/content";
import { getSettings } from "./repositories/settings";

// The one place that decides an item's next step. "Start" in the studio and
// the automation chain (after every finished job of an item that runs on its
// own) both come here, so manual and automatic runs follow the same rules:
//
//   idea/draft -> script -> [approval] -> storyboard -> voice over -> render -> [publish]
//
// Approval is skipped only when the owner switched on "approve scripts
// automatically"; publishing runs only when "ask before posting" is off and
// publish accounts (with the user's own TikTok and YouTube answers) are set.

export type Advance =
	| { started: JobKind; publicationId?: string }
	| { stopped: "active" | "needs_approval" | "done" | "no_publish_setup"; note: string };

type Starter = (kind: JobKind, extra?: { publicationId?: string }) => Promise<void>;

async function ownerOf(env: AppEnv, workspaceId: string) {
	const ws = await env.DB
		.prepare("select owner_user_id from workspaces where id = ?")
		.bind(workspaceId)
		.first<{ owner_user_id: string }>();
	if (!ws) throw new ApiError(404, "NOT_FOUND", "Workspace not found.");
	return ws.owner_user_id;
}

async function isConnected(env: AppEnv, userId: string, provider: string) {
	const row = await env.DB
		.prepare("select state from connector_status where user_id = ? and provider = ?")
		.bind(userId, provider)
		.first<{ state: string }>();
	return row?.state === "connected";
}

const OFFSETS: Record<string, string> = { "Asia/Jakarta": "+07:00", "Asia/Makassar": "+08:00", "Asia/Jayapura": "+09:00" };

/** Next HH:MM in the user's zone (Indonesian zones have no DST), at least 2 minutes ahead. */
export function nextPostingTime(hhmm: string, timezone: string, now = Date.now()) {
	const offset = OFFSETS[timezone] ?? "+07:00";
	const offMin = (offset.startsWith("-") ? -1 : 1) * (Number(offset.slice(1, 3)) * 60 + Number(offset.slice(4, 6)));
	const local = new Date(now + offMin * 60_000);
	const [h, m] = hhmm.split(":").map(Number);
	let target = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), h, m) - offMin * 60_000;
	if (target < now + 2 * 60_000) target += 24 * 60 * 60_000;
	const t = new Date(target + offMin * 60_000).toISOString().slice(0, 16);
	return `${t}:00${offset}`;
}

/** The publish request automation sends, built only from the user's own saved answers. */
async function autoPublishBody(
	env: AppEnv,
	ownerId: string,
	defaults: ProjectDefaults,
	timezone: string,
	content: { title: string; meta: string },
): Promise<{ body: PublishBody } | { note: string }> {
	if (defaults.confirmPost) return { note: "Video selesai. Publish dari Content Review (konfirmasi sebelum posting aktif)." };
	if (!defaults.publishAccounts.length) return { note: "Video selesai. Pilih akun publish otomatis di Settings → Default proyek." };
	const accounts = await listAccounts(env, await keyFor(env, ownerId, "tebar"));
	const targets: PublishBody["targets"] = [];
	const skipped: string[] = [];
	for (const id of defaults.publishAccounts) {
		const a = accounts.find((x) => x.id === id && x.status === "active");
		if (!a) continue;
		if (a.platform === "tiktok") {
			if (!defaults.tiktokPrivacy) {
				skipped.push("TikTok (privasi belum dipilih)");
				continue;
			}
			targets.push({ accountId: a.id, privacyLevel: defaults.tiktokPrivacy });
		} else if (a.platform === "youtube") {
			if (defaults.youtubeMadeForKids === null) {
				skipped.push("YouTube (pertanyaan anak-anak belum dijawab)");
				continue;
			}
			targets.push({ accountId: a.id, youtubeTitle: content.title.slice(0, 100), madeForKids: defaults.youtubeMadeForKids });
		} else targets.push({ accountId: a.id });
	}
	if (!targets.length)
		return { note: `Video selesai, tapi tidak ada akun publish yang siap${skipped.length ? `: ${skipped.join(", ")}` : ""}.` };
	const meta = parseMeta(content.meta);
	const kit = meta.publishKit as { captionCopy?: string; hashtags?: string[] } | undefined;
	const caption = [
		(kit?.captionCopy ?? (typeof meta.caption === "string" ? meta.caption : "")).trim(),
		(kit?.hashtags ?? (Array.isArray(meta.keywords) ? (meta.keywords as string[]).map((k) => `#${k.replace(/\s+/g, "")}`) : [])).join(" "),
	]
		.filter(Boolean)
		.join("\n\n") || content.title;
	return {
		body: {
			caption,
			aiLabel: (meta.publishSettings as { aiLabelEnabled?: boolean } | undefined)?.aiLabelEnabled !== false,
			targets,
			...(defaults.publishWhen === "time"
				? { mode: "schedule" as const, scheduledAt: nextPostingTime(defaults.time, timezone) }
				: { mode: "now" as const }),
		},
	};
}

/**
 * Starts the item's next step and returns what happened. `auto` marks an
 * automation run: approval is skipped only if the owner allows it.
 */
export async function advance(
	env: AppEnv,
	workspaceId: string,
	contentId: string,
	start: Starter,
	{ auto = false, approve = false }: { auto?: boolean; approve?: boolean } = {},
): Promise<Advance> {
	if (await activeJobForContent(env.DB, contentId)) return { stopped: "active", note: "Item ini sedang diproses." };
	let content = await getContent(env.DB, workspaceId, contentId);
	let stage = content.stage;
	if (stage === "failed") {
		stage = await retryContent(env.DB, workspaceId, contentId);
		content = await getContent(env.DB, workspaceId, contentId);
	}
	const ownerId = await ownerOf(env, workspaceId);
	const settings = await getSettings(env.DB, ownerId);

	if (stage === "draft" || stage === "idea") {
		await start("script");
		return { started: "script" };
	}
	if (stage === "script_review") {
		if (!approve && !(auto && settings.defaults.autoApproveScript))
			return { stopped: "needs_approval", note: "Naskah menunggu persetujuanmu." };
		const script = await latestScript(env.DB, contentId);
		if (!script) return { stopped: "needs_approval", note: "Naskah belum ada." };
		await approveScript(env.DB, script.id);
		await moveStage(env.DB, workspaceId, contentId, "script_approved");
		await mergeMeta(env.DB, workspaceId, contentId, { approved: true });
		stage = "script_approved";
	}
	if (stage === "script_approved") {
		await start("storyboard");
		return { started: "storyboard" };
	}
	if (stage === "asset_generating") {
		// Voice over from the user's ElevenLabs account when linked; else a silent render.
		const kind: JobKind = (await isConnected(env, ownerId, "elevenlabs")) ? "voice" : "render";
		await start(kind);
		return { started: kind };
	}
	if (stage === "voice_ready" || stage === "revision_required") {
		await start("render");
		return { started: "render" };
	}
	if (stage === "completed") {
		const done = await env.DB
			.prepare("select 1 from publications where content_id = ? and status not in ('failed','canceled') limit 1")
			.bind(contentId)
			.first();
		if (done) return { stopped: "done", note: "Video sudah dikirim ke Tebar." };
		if (!auto) return { stopped: "done", note: "Video selesai. Publish dari Content Review." };
		if (!(await isConnected(env, ownerId, "tebar")))
			return { stopped: "no_publish_setup", note: "Video selesai. Hubungkan Tebar untuk publish otomatis." };
		const plan = await autoPublishBody(env, ownerId, settings.defaults, settings.timezone, content);
		if ("note" in plan) return { stopped: "no_publish_setup", note: plan.note };
		const publicationId = await createPublication(env, workspaceId, contentId, plan.body);
		await start("publish", { publicationId });
		return { started: "publish", publicationId };
	}
	return { stopped: "active", note: "Item ini sedang diproses." };
}

/** Creates the job row with its parameters; the caller decides how it starts. */
export async function newJob(env: AppEnv, workspaceId: string, contentId: string, kind: JobKind, extra: Record<string, unknown> = {}) {
	const job = await createJob(env.DB, workspaceId, { kind, contentId });
	await env.DB.prepare("update production_jobs set params = ? where id = ?").bind(JSON.stringify(extra), job.id).run();
	return job;
}

/** True when the item has a voice over that can be reused (for the UI). */
export const hasVoice = async (db: D1Database, contentId: string) => Boolean(await getAsset(db, contentId, "audio"));

import { z } from "zod";

import type { AppEnv } from "./env";
import { ApiError } from "./http";
import { newId } from "./crypto";
import {
	AI_LABEL_OPTION,
	VIDEO_PLATFORMS,
	createPost,
	getPost,
	listAccounts,
	tiktokCreatorInfo,
	uploadVideo,
	type TebarAccount,
	type TebarPost,
} from "./providers/tebar";
import { publicationView } from "./publication-view";
import { keyFor } from "./repositories/connectors";
import { getContent, getVideoAsset, parseMeta } from "./repositories/content";

// Publishing a rendered MP4 through Tebar. The server re-checks every rule the
// dialog shows (own active accounts, TikTok privacy chosen by the user, YouTube
// title and made-for-kids answered, schedule in the future) before any upload.

export const publishBody = z.object({
	caption: z.string().max(5000).default(""),
	aiLabel: z.boolean().default(true),
	mode: z.enum(["now", "schedule"]),
	/** ISO 8601 with an offset, e.g. 2026-12-01T19:00:00+07:00. Only for mode "schedule". */
	scheduledAt: z.string().optional(),
	targets: z
		.array(
			z.object({
				accountId: z.string().min(1),
				privacyLevel: z.string().optional(),
				youtubeTitle: z.string().optional(),
				madeForKids: z.boolean().optional(),
			}),
		)
		.min(1, "Pilih minimal satu akun.")
		.max(20),
});
export type PublishBody = z.infer<typeof publishBody>;

async function ownerOf(env: AppEnv, workspaceId: string) {
	const ws = await env.DB
		.prepare("select owner_user_id from workspaces where id = ?")
		.bind(workspaceId)
		.first<{ owner_user_id: string }>();
	if (!ws) throw new ApiError(404, "NOT_FOUND", "Workspace not found.");
	return ws.owner_user_id;
}

/** The user's Tebar accounts that can take a video, with TikTok privacy choices. */
export async function publishAccounts(env: AppEnv, userId: string) {
	const key = await keyFor(env, userId, "tebar");
	const all = await listAccounts(env, key);
	const usable = all.filter((a) => VIDEO_PLATFORMS.includes(a.platform));
	return Promise.all(
		usable.map(async (a) => ({
			id: a.id,
			platform: a.platform,
			name: a.display_name || a.username || a.platform,
			username: a.username,
			avatarUrl: a.avatar_url,
			active: a.status === "active" && !a.plan_suspended,
			status: a.plan_suspended ? "plan_suspended" : a.status,
			tiktok: a.platform === "tiktok" && a.status === "active" ? await tiktokCreatorInfo(env, key, a.id) : null,
		})),
	);
}

function fieldError(field: string, message: string): never {
	throw new ApiError(400, "VALIDATION", message, false, { [field]: message });
}

/** Checks the request against the user's real accounts and builds Tebar targets. */
async function buildTargets(env: AppEnv, key: string, body: PublishBody, coverMs: number | null) {
	const accounts = new Map<string, TebarAccount>((await listAccounts(env, key)).map((a) => [a.id, a]));
	return Promise.all(
		body.targets.map(async (t, i) => {
			const a = accounts.get(t.accountId);
			if (!a) fieldError(`targets.${i}`, "Akun ini tidak ada di Tebar-mu.");
			if (a.status !== "active" || a.plan_suspended)
				fieldError(`targets.${i}`, `Akun ${a.display_name || a.username || a.platform} tidak aktif di Tebar. Hubungkan ulang di Tebar.`);
			if (!VIDEO_PLATFORMS.includes(a.platform))
				fieldError(`targets.${i}`, `${a.platform} tidak bisa menerima video dari Kreyator.`);
			const options: Record<string, unknown> = {};
			if (a.platform === "tiktok") {
				const info = await tiktokCreatorInfo(env, key, a.id);
				if (!info.publicOnly) {
					if (!t.privacyLevel) fieldError(`targets.${i}.privacyLevel`, "Pilih privasi TikTok.");
					if (info.privacyOptions.length && !info.privacyOptions.includes(t.privacyLevel))
						fieldError(`targets.${i}.privacyLevel`, "Pilihan privasi TikTok tidak tersedia untuk akun ini.");
					options.privacy_level = t.privacyLevel;
				}
			}
			if (a.platform === "youtube") {
				const title = (t.youtubeTitle ?? "").trim();
				if (!title || title.length > 100 || /[<>]/.test(title))
					fieldError(`targets.${i}.youtubeTitle`, "Judul YouTube wajib, 1-100 karakter, tanpa < atau >.");
				if (typeof t.madeForKids !== "boolean")
					fieldError(`targets.${i}.madeForKids`, "Jawab apakah video ini dibuat untuk anak-anak.");
				options.title = title;
				options.made_for_kids = t.madeForKids;
			}
			// Cover: the frame the user picked in Content Review (TikTok and Instagram reels take a time).
			if (coverMs !== null && a.platform === "tiktok") options.video_cover_timestamp_ms = coverMs;
			if (coverMs !== null && a.platform === "instagram") options.thumb_offset_ms = coverMs;
			const label = AI_LABEL_OPTION[a.platform];
			if (body.aiLabel && label) options[label] = true;
			return { account_id: a.id, ...(Object.keys(options).length ? { options } : {}) };
		}),
	);
}

function checkSchedule(body: PublishBody) {
	if (body.mode === "now") return undefined;
	const at = body.scheduledAt ?? "";
	if (!/([+-]\d{2}:\d{2}|Z)$/.test(at) || Number.isNaN(Date.parse(at)))
		fieldError("scheduledAt", "Waktu jadwal tidak valid.");
	if (Date.parse(at) < Date.now() + 60_000) fieldError("scheduledAt", "Jadwal harus minimal 1 menit dari sekarang.");
	return at;
}

/** Validates, then records a queued publication. The upload and post run as a job. */
export async function createPublication(env: AppEnv, workspaceId: string, contentId: string, body: PublishBody) {
	const content = await getContent(env.DB, workspaceId, contentId);
	if (content.stage !== "completed")
		throw new ApiError(409, "NOT_RENDERED", "Render videonya dulu sebelum publish.");
	const video = await getVideoAsset(env.DB, workspaceId, contentId);
	if (!video?.storageKey) throw new ApiError(409, "NOT_RENDERED", "Video belum ada.");
	const active = await env.DB
		.prepare("select 1 from publications where content_id = ? and status in ('queued','uploading') limit 1")
		.bind(contentId)
		.first();
	if (active) throw new ApiError(409, "PUBLISH_ACTIVE", "Video ini sedang dikirim ke Tebar.");

	const key = await keyFor(env, await ownerOf(env, workspaceId), "tebar");
	const scheduledAt = checkSchedule(body);
	const coverSec = parseMeta(content.meta).coverTimeSec;
	const coverMs = typeof coverSec === "number" && coverSec >= 0 ? Math.round(coverSec * 1000) : null;
	const targets = await buildTargets(env, key, body, coverMs);
	const id = newId();
	const now = Date.now();
	await env.DB
		.prepare(
			`insert into publications (id, workspace_id, content_id, mode, scheduled_at, caption, request, status, created_at, updated_at)
			 values (?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?)`,
		)
		.bind(id, workspaceId, contentId, body.mode, scheduledAt ?? null, body.caption, JSON.stringify({ targets }), now, now)
		.run();
	return id;
}

const update = (db: D1Database, id: string, patch: Record<string, string | number | null>) => {
	const keys = Object.keys(patch);
	return db
		.prepare(`update publications set ${keys.map((k) => `${k} = ?`).join(", ")}, updated_at = ? where id = ?`)
		.bind(...keys.map((k) => patch[k]), Date.now(), id)
		.run();
};

const fromPost = (post: TebarPost) => ({
	status: post.status === "draft" ? "scheduled" : post.status,
	targets: JSON.stringify(
		(post.targets ?? []).map((t) => ({
			accountId: t.account_id,
			platform: t.platform,
			name: t.display_name || t.username || t.platform,
			status: t.status,
			permalink: t.permalink,
			errorCode: t.error_code,
			errorMessage: t.error_message,
		})),
	),
});

/** Job body: MP4 from R2 to Tebar, then one post to every chosen account. */
export async function runPublication(env: AppEnv, workspaceId: string, publicationId: string) {
	const pub = await env.DB
		.prepare("select * from publications where id = ? and workspace_id = ?")
		.bind(publicationId, workspaceId)
		.first<Record<string, string | null>>();
	if (!pub) throw new ApiError(404, "NOT_FOUND", "Publication not found.");
	if (pub.status !== "queued" && pub.status !== "uploading") return;
	try {
		if (!env.MEDIA) throw new ApiError(503, "STORAGE_NOT_CONFIGURED", "Penyimpanan video belum disiapkan.");
		const key = await keyFor(env, await ownerOf(env, workspaceId), "tebar");
		let mediaId = pub.provider_media_id;
		if (!mediaId) {
			await update(env.DB, publicationId, { status: "uploading" });
			const video = await getVideoAsset(env.DB, workspaceId, pub.content_id!);
			const obj = video?.storageKey ? await env.MEDIA.get(video.storageKey) : null;
			if (!obj) throw new ApiError(409, "NOT_RENDERED", "Video tidak ditemukan di penyimpanan.");
			mediaId = (await uploadVideo(env, key, await obj.arrayBuffer(), `kreyator-${pub.content_id}.mp4`)).id;
			await update(env.DB, publicationId, { provider_media_id: mediaId });
		}
		const req = JSON.parse(pub.request ?? "{}") as { targets: { account_id: string; options?: Record<string, unknown> }[] };
		// The publication id is the idempotency key: a retried job never posts twice.
		const post = await createPost(
			env,
			key,
			{
				content: pub.caption ?? "",
				media_ids: [mediaId],
				targets: req.targets,
				...(pub.mode === "schedule" && pub.scheduled_at ? { scheduled_at: pub.scheduled_at } : {}),
			},
			publicationId,
		);
		await update(env.DB, publicationId, { provider_post_id: post.id, ...fromPost(post) });
	} catch (err) {
		await update(env.DB, publicationId, {
			status: "failed",
			error_code: err instanceof ApiError ? err.code : "INTERNAL",
			error_message: err instanceof ApiError ? err.message : "Publish gagal.",
		});
		throw err;
	}
}

/** Reads the post back from Tebar: per-account status, links and errors. */
export async function refreshPublication(env: AppEnv, workspaceId: string, publicationId: string) {
	const pub = await env.DB
		.prepare("select provider_post_id, status from publications where id = ? and workspace_id = ?")
		.bind(publicationId, workspaceId)
		.first<{ provider_post_id: string | null; status: string }>();
	if (!pub) throw new ApiError(404, "NOT_FOUND", "Publication not found.");
	if (pub.provider_post_id) {
		const key = await keyFor(env, await ownerOf(env, workspaceId), "tebar");
		await update(env.DB, publicationId, fromPost(await getPost(env, key, pub.provider_post_id)));
	}
	return getPublication(env.DB, workspaceId, publicationId);
}

export async function getPublication(db: D1Database, workspaceId: string, id: string) {
	const row = await db
		.prepare(
			"select id, content_id, mode, scheduled_at, status, targets, error_code, error_message, created_at from publications where id = ? and workspace_id = ?",
		)
		.bind(id, workspaceId)
		.first<Record<string, string | number | null>>();
	if (!row) throw new ApiError(404, "NOT_FOUND", "Publication not found.");
	return publicationView(row);
}

import { unzipSync } from "fflate";

import { VIDEO_STYLE_TEMPLATES } from "../app/features/studio/presets";
import type { TemplateLook } from "../app/features/studio/types";
import { newId } from "./crypto";
import type { AppEnv } from "./env";
import { ApiError } from "./http";

// Video templates: the built-in Kreyator skills (presets.ts) plus templates the
// user adds from a skill, either uploaded (SKILL.md, .md/.txt files or a .zip)
// or read from a public GitHub repo. Only text is kept: the skill becomes the
// AI's instructions for that template. Scripts in a skill are never executed;
// the video is rendered with one of the built-in looks.

export const LOOKS: TemplateLook[] = ["biografi", "vox", "whiteboard"];
export const MAX_SKILL_CHARS = 60_000;
const MAX_FILE_BYTES = 400_000;
const MAX_ARCHIVE_BYTES = 5_000_000;
const MAX_FILES = 40;
const TEXT_EXT = /\.(md|mdx|txt)$/i;
const SKIP_PATH = /(^|\/)(node_modules|\.git|dist|build|vendor|__MACOSX)\//i;

export interface ResolvedTemplate {
	id: string;
	name: string;
	look: TemplateLook;
	tagline: string;
	pacingLabel: string;
	avgSceneDurationSec: number;
	aiPromptDirective: string;
	skill: string;
	builtin: boolean;
}

interface Row {
	id: string;
	workspace_id: string;
	name: string;
	description: string;
	look: string;
	skill: string;
	source: string;
	source_url: string | null;
	files: string;
	example_key: string | null;
	created_at: number;
	updated_at: number;
}

const isLook = (v: unknown): v is TemplateLook => typeof v === "string" && (LOOKS as string[]).includes(v);

/** The template an item uses: a built-in by id, the workspace's own, else the first built-in. */
export async function resolveTemplate(db: D1Database, workspaceId: string, id: unknown): Promise<ResolvedTemplate> {
	const builtin = VIDEO_STYLE_TEMPLATES.find((t) => t.id === id);
	if (builtin) return { ...builtin, builtin: true };
	if (typeof id === "string" && id) {
		const row = await db
			.prepare("select * from video_templates where id = ? and workspace_id = ?")
			.bind(id, workspaceId)
			.first<Row>();
		if (row) {
			const base = VIDEO_STYLE_TEMPLATES.find((t) => t.look === row.look) ?? VIDEO_STYLE_TEMPLATES[0];
			return {
				id: row.id,
				name: row.name,
				look: isLook(row.look) ? row.look : base.look,
				tagline: row.description || base.tagline,
				pacingLabel: base.pacingLabel,
				avgSceneDurationSec: base.avgSceneDurationSec,
				aiPromptDirective: "",
				skill: row.skill,
				builtin: false,
			};
		}
	}
	return { ...VIDEO_STYLE_TEMPLATES[0], builtin: true };
}

export function templateView(r: Row) {
	return {
		id: r.id,
		name: r.name,
		description: r.description,
		look: (isLook(r.look) ? r.look : "biografi") as TemplateLook,
		source: r.source as "upload" | "github",
		sourceUrl: r.source_url,
		files: JSON.parse(r.files || "[]") as string[],
		exampleUrl: r.example_key ? `/api/v1/templates/${r.id}/example` : null,
		skillChars: r.skill.length,
		skillPreview: r.skill.slice(0, 4000),
		createdAt: r.created_at,
	};
}

export async function listTemplates(db: D1Database, workspaceId: string) {
	const { results } = await db
		.prepare("select * from video_templates where workspace_id = ? order by created_at desc")
		.bind(workspaceId)
		.all<Row>();
	return results.map(templateView);
}

export async function getTemplateRow(db: D1Database, workspaceId: string, id: string) {
	const row = await db
		.prepare("select * from video_templates where id = ? and workspace_id = ?")
		.bind(id, workspaceId)
		.first<Row>();
	if (!row) throw new ApiError(404, "NOT_FOUND", "Template tidak ditemukan.");
	return row;
}

export async function insertTemplate(
	db: D1Database,
	workspaceId: string,
	t: { name: string; description: string; look: TemplateLook; skill: string; source: "upload" | "github"; sourceUrl?: string | null; files: string[] },
) {
	const id = newId();
	const now = Date.now();
	await db
		.prepare(
			`insert into video_templates (id, workspace_id, name, description, look, skill, source, source_url, files, created_at, updated_at)
			 values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		)
		.bind(id, workspaceId, t.name, t.description, t.look, t.skill, t.source, t.sourceUrl ?? null, JSON.stringify(t.files), now, now)
		.run();
	return templateView(await getTemplateRow(db, workspaceId, id));
}

export async function updateTemplate(
	db: D1Database,
	workspaceId: string,
	id: string,
	patch: { name?: string; description?: string; look?: TemplateLook; exampleKey?: string | null },
) {
	await getTemplateRow(db, workspaceId, id);
	const sets: string[] = [];
	const vals: unknown[] = [];
	if (patch.name !== undefined) (sets.push("name = ?"), vals.push(patch.name));
	if (patch.description !== undefined) (sets.push("description = ?"), vals.push(patch.description));
	if (patch.look !== undefined) (sets.push("look = ?"), vals.push(patch.look));
	if (patch.exampleKey !== undefined) (sets.push("example_key = ?"), vals.push(patch.exampleKey));
	sets.push("updated_at = ?");
	vals.push(Date.now());
	await db
		.prepare(`update video_templates set ${sets.join(", ")} where id = ? and workspace_id = ?`)
		.bind(...vals, id, workspaceId)
		.run();
	return templateView(await getTemplateRow(db, workspaceId, id));
}

export async function deleteTemplate(env: AppEnv, workspaceId: string, id: string) {
	const row = await getTemplateRow(env.DB, workspaceId, id);
	await env.DB.prepare("delete from video_templates where id = ? and workspace_id = ?").bind(id, workspaceId).run();
	if (row.example_key && env.MEDIA) await env.MEDIA.delete(row.example_key);
}

// ------------------------------------------------------------ reading skills

export interface SkillFile {
	path: string;
	text: string;
}

export interface ParsedSkill {
	name: string | null;
	description: string | null;
	skill: string;
	files: string[];
	look: TemplateLook;
}

const decoder = new TextDecoder("utf-8", { fatal: false });

/** YAML front matter `name:` / `description:` of a SKILL.md, and the text without it. */
function frontMatter(md: string) {
	const m = /^---\s*\n([\s\S]*?)\n---\s*\n?/.exec(md);
	if (!m) return { name: null, description: null, body: md };
	const field = (k: string) => {
		const r = new RegExp(`^${k}:\\s*(.+)$`, "m").exec(m[1]);
		return r ? r[1].trim().replace(/^["']|["']$/g, "") : null;
	};
	return { name: field("name"), description: field("description"), body: md.slice(m[0].length) };
}

const LOOK_WORDS: Record<TemplateLook, RegExp> = {
	whiteboard: /whiteboard|papan tulis|spidol|dry-erase|chalk|hand-drawn|gambar tangan/g,
	vox: /\bvox\b|collage|kolase|newsprint|koran|paper cut|torn paper/g,
	biografi: /biograf|profil tokoh|editorial|motion graphic|portrait/g,
};

/**
 * Guesses the render look; the user can change it afterwards. The skill's name
 * and description decide first (a skill often mentions the other styles in its
 * body), then the most frequent style words in the text.
 */
export function guessLook(head: string, body = ""): TemplateLook {
	const count = (s: string) =>
		(Object.keys(LOOK_WORDS) as TemplateLook[])
			.map((l) => [l, (s.toLowerCase().match(LOOK_WORDS[l]) ?? []).length] as const)
			.sort((a, b) => b[1] - a[1]);
	const h = count(head);
	if (h[0][1] > 0 && h[0][1] > h[1][1]) return h[0][0];
	const b = count(`${head} ${body}`);
	return b[0][1] > 0 && b[0][1] > b[1][1] ? b[0][0] : "biografi";
}

/**
 * Builds the template text from a skill's files: SKILL.md (or the first .md)
 * first, then the other text files with their paths, within MAX_SKILL_CHARS.
 */
export function assembleSkill(files: SkillFile[]): ParsedSkill {
	const text = files.filter((f) => TEXT_EXT.test(f.path) && !SKIP_PATH.test(`${f.path}`) && f.text.trim());
	if (!text.length) throw new ApiError(400, "NO_SKILL_TEXT", "Tidak ada file teks skill (.md atau .txt) yang bisa dibaca.");
	const main =
		text.find((f) => /(^|\/)SKILL\.md$/i.test(f.path)) ?? text.find((f) => /(^|\/)README\.md$/i.test(f.path)) ?? text[0];
	const fm = frontMatter(main.text);
	const rest = text.filter((f) => f !== main).sort((a, b) => a.path.localeCompare(b.path));
	let skill = fm.body.trim();
	const used = [main.path];
	for (const f of rest) {
		const block = `\n\n## File: ${f.path}\n${f.text.trim()}`;
		if (skill.length + block.length > MAX_SKILL_CHARS) continue;
		skill += block;
		used.push(f.path);
	}
	return {
		name: fm.name,
		description: fm.description,
		skill: skill.slice(0, MAX_SKILL_CHARS),
		files: used,
		look: guessLook(`${fm.name ?? ""} ${fm.description ?? ""}`, skill.slice(0, 8000)),
	};
}

/** Uploaded files: text files as they are, .zip archives unpacked (text files only). */
export function filesFromUpload(uploads: { name: string; bytes: Uint8Array }[]): SkillFile[] {
	const out: SkillFile[] = [];
	for (const u of uploads) {
		if (/\.zip$/i.test(u.name)) {
			if (u.bytes.byteLength > MAX_ARCHIVE_BYTES) throw new ApiError(413, "TOO_LARGE", "File zip maksimal 5 MB.");
			let entries: Record<string, Uint8Array>;
			try {
				entries = unzipSync(u.bytes, {
					filter: (f) => TEXT_EXT.test(f.name) && !SKIP_PATH.test(f.name) && f.originalSize <= MAX_FILE_BYTES,
				});
			} catch {
				throw new ApiError(400, "BAD_ZIP", `${u.name} bukan file zip yang bisa dibuka.`);
			}
			for (const [path, bytes] of Object.entries(entries)) {
				if (out.length >= MAX_FILES) break;
				out.push({ path, text: decoder.decode(bytes) });
			}
		} else if (TEXT_EXT.test(u.name)) {
			if (u.bytes.byteLength > MAX_FILE_BYTES) throw new ApiError(413, "TOO_LARGE", `${u.name} terlalu besar (maks 400 KB).`);
			out.push({ path: u.name, text: decoder.decode(u.bytes) });
		} else {
			throw new ApiError(400, "UNSUPPORTED_FILE", `${u.name}: unggah SKILL.md, file .md/.txt, atau .zip berisi skill.`);
		}
	}
	// A zip with one top folder: drop it so paths read like the repo's.
	const tops = new Set(out.map((f) => f.path.split("/")[0]));
	if (tops.size === 1 && out.every((f) => f.path.includes("/"))) {
		const top = [...tops][0];
		for (const f of out) f.path = f.path.slice(top.length + 1);
	}
	return out;
}

// ------------------------------------------------------------------ GitHub

export interface GithubRef {
	owner: string;
	repo: string;
	ref: string | null;
	path: string;
}

/** github.com/owner/repo[/tree|blob/ref/path] */
export function parseGithubUrl(url: string): GithubRef {
	let u: URL;
	try {
		u = new URL(url.trim());
	} catch {
		throw new ApiError(400, "BAD_URL", "Masukkan URL GitHub, contoh: https://github.com/pemilik/repo");
	}
	if (u.hostname !== "github.com" && u.hostname !== "www.github.com")
		throw new ApiError(400, "BAD_URL", "Hanya URL github.com yang didukung.");
	const parts = u.pathname.split("/").filter(Boolean);
	if (parts.length < 2) throw new ApiError(400, "BAD_URL", "URL harus menunjuk ke repo: https://github.com/pemilik/repo");
	const [owner, repoRaw, kind, ref, ...rest] = parts;
	const repo = repoRaw.replace(/\.git$/, "");
	const valid = /^[A-Za-z0-9_.-]+$/;
	if (!valid.test(owner) || !valid.test(repo)) throw new ApiError(400, "BAD_URL", "Nama pemilik atau repo tidak valid.");
	if (kind === "tree" || kind === "blob") {
		const path = rest.join("/");
		// A link to a file: use its folder.
		return { owner, repo, ref: ref ?? null, path: kind === "blob" ? path.split("/").slice(0, -1).join("/") : path };
	}
	return { owner, repo, ref: null, path: "" };
}

const GH_HEADERS = { Accept: "application/vnd.github+json", "User-Agent": "kreyator-template-import" };

async function gh<T>(url: string): Promise<T> {
	let res: Response;
	try {
		res = await fetch(url, { headers: GH_HEADERS, signal: AbortSignal.timeout(20_000) });
	} catch {
		throw new ApiError(504, "GITHUB_UNREACHABLE", "Tidak bisa menghubungi GitHub. Coba lagi.", true);
	}
	if (res.status === 404) throw new ApiError(404, "GITHUB_NOT_FOUND", "Repo atau folder tidak ditemukan. Pastikan repo-nya publik.");
	if (res.status === 403 || res.status === 429)
		throw new ApiError(429, "GITHUB_RATE_LIMITED", "GitHub membatasi permintaan. Coba lagi beberapa menit lagi.", true);
	if (!res.ok) throw new ApiError(502, "GITHUB_ERROR", `GitHub menjawab ${res.status}.`, true);
	return (await res.json()) as T;
}

/**
 * Reads the skills of a public GitHub repo: every folder with a SKILL.md under
 * the given path (or the path itself), each with its text files. Max 10 skills.
 */
export async function skillsFromGithub(env: { PROVIDER_BASE_URL?: string }, url: string) {
	const r = parseGithubUrl(url);
	const api = env.PROVIDER_BASE_URL ? `${env.PROVIDER_BASE_URL}/gh-api` : "https://api.github.com";
	const raw = env.PROVIDER_BASE_URL ? `${env.PROVIDER_BASE_URL}/gh-raw` : "https://raw.githubusercontent.com";
	const ref = r.ref ?? (await gh<{ default_branch: string }>(`${api}/repos/${r.owner}/${r.repo}`)).default_branch;
	const tree = await gh<{ tree: { path: string; type: string; size?: number }[]; truncated?: boolean }>(
		`${api}/repos/${r.owner}/${r.repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`,
	);
	const inPath = (p: string) => !r.path || p === r.path || p.startsWith(`${r.path}/`);
	const blobs = tree.tree.filter((n) => n.type === "blob" && inPath(n.path) && !SKIP_PATH.test(n.path));
	let roots = blobs
		.filter((n) => /(^|\/)SKILL\.md$/i.test(n.path))
		.map((n) => n.path.split("/").slice(0, -1).join("/"));
	if (!roots.length) {
		// No SKILL.md: treat the folder itself as one skill if it has markdown.
		if (!blobs.some((n) => TEXT_EXT.test(n.path)))
			throw new ApiError(400, "NO_SKILL_TEXT", "Tidak ada SKILL.md atau file .md di repo/folder ini.");
		roots = [r.path];
	}
	roots = roots.slice(0, 10);
	const skills: (ParsedSkill & { sourceUrl: string; root: string })[] = [];
	for (const root of roots) {
		const files = blobs
			.filter((n) => TEXT_EXT.test(n.path) && (!root || n.path.startsWith(`${root}/`)) && (n.size ?? 0) <= MAX_FILE_BYTES)
			// Skills nested inside this one belong to themselves.
			.filter((n) => !roots.some((o) => o !== root && o.startsWith(`${root}/`) && n.path.startsWith(`${o}/`)))
			.slice(0, MAX_FILES);
		const texts: SkillFile[] = [];
		for (const f of files) {
			const res = await fetch(`${raw}/${r.owner}/${r.repo}/${encodeURIComponent(ref)}/${f.path.split("/").map(encodeURIComponent).join("/")}`, {
				headers: { "User-Agent": GH_HEADERS["User-Agent"] },
				signal: AbortSignal.timeout(20_000),
			}).catch(() => null);
			if (!res?.ok) continue;
			texts.push({ path: root ? f.path.slice(root.length + 1) : f.path, text: await res.text() });
		}
		const parsed = assembleSkill(texts);
		skills.push({
			...parsed,
			name: parsed.name ?? (root.split("/").pop() || r.repo),
			root,
			sourceUrl: `https://github.com/${r.owner}/${r.repo}/tree/${ref}${root ? `/${root}` : ""}`,
		});
	}
	return skills;
}

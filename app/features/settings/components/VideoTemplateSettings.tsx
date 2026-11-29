import { useEffect, useRef, useState } from "react";
import { ExternalLink, FileUp, GitBranch as Github, Trash2, Upload } from "lucide-react";

import { ApiRequestError, api } from "../../../shared/api";
import { TemplatePreview } from "../../studio/components/TemplatePreview";
import { VIDEO_STYLE_TEMPLATES } from "../../studio/presets";
import type { TemplateLook } from "../../studio/types";
import {
	type CustomTemplateView,
	customTemplates,
	fromCustom,
	reloadVideoTemplates,
	useVideoTemplates,
} from "../../studio/video-templates";
import { useSettings } from "../use-settings";
import { Spinner, btnGhost, btnPrimary, cardCls, inputCls, labelCls } from "./ui";

const LOOK_LABEL: Record<TemplateLook, string> = {
	biografi: "Biografi editorial",
	vox: "Kolase koran (Vox)",
	whiteboard: "Whiteboard",
};

const message = (err: unknown, fallback: string) =>
	err instanceof ApiRequestError || err instanceof Error ? err.message : fallback;

/**
 * Video templates: the built-in Kreyator skills with their example videos, and
 * the user's own templates made from a skill (uploaded files or a GitHub repo).
 */
export function VideoTemplateSettings() {
	const s = useSettings();
	useVideoTemplates();
	const custom = customTemplates();
	const [mode, setMode] = useState<"upload" | "github">("upload");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [files, setFiles] = useState<File[]>([]);
	const [example, setExample] = useState<File | null>(null);
	const [name, setName] = useState("");
	const [look, setLook] = useState<TemplateLook | "auto">("auto");
	const [url, setUrl] = useState("");
	const fileRef = useRef<HTMLInputElement>(null);
	const exampleRef = useRef<HTMLInputElement>(null);

	useEffect(() => {
		void reloadVideoTemplates();
	}, []);

	const reset = () => {
		setFiles([]);
		setExample(null);
		setName("");
		setUrl("");
		setLook("auto");
		if (fileRef.current) fileRef.current.value = "";
		if (exampleRef.current) exampleRef.current.value = "";
	};

	const submit = async () => {
		setBusy(true);
		setError(null);
		try {
			if (mode === "upload") {
				const form = new FormData();
				for (const f of files) form.append("files", f);
				if (name.trim()) form.append("name", name.trim());
				if (look !== "auto") form.append("look", look);
				if (example) form.append("example", example);
				const r = await api<{ template: CustomTemplateView }>("/api/v1/templates/upload", { method: "POST", body: form });
				s.say(`Template "${r.template.name}" ditambahkan.`);
			} else {
				const r = await api<{ templates: CustomTemplateView[] }>("/api/v1/templates/github", {
					method: "POST",
					body: { url: url.trim(), ...(look !== "auto" ? { look } : {}) },
				});
				s.say(
					r.templates.length > 1
						? `${r.templates.length} template ditambahkan dari GitHub.`
						: `Template "${r.templates[0]?.name}" ditambahkan dari GitHub.`,
				);
			}
			reset();
			await reloadVideoTemplates();
		} catch (err) {
			setError(message(err, "Template gagal ditambahkan."));
		} finally {
			setBusy(false);
		}
	};

	const canSubmit = mode === "upload" ? files.length > 0 : /github\.com\//.test(url);

	return (
		<section className="space-y-6">
			<div>
				<h2 className="font-display text-lg font-semibold">Template video</h2>
				<p className="mt-1 max-w-2xl text-sm text-ink-muted">
					Template menentukan struktur naskah, storyboard, dan tampilan video. Template bawaan berasal dari skill Kreyator.
					Kamu bisa menambah template sendiri dari skill: unggah file atau ambil dari repo GitHub.
				</p>
			</div>

			<div>
				<h3 className="mb-3 text-sm font-semibold">Bawaan</h3>
				<div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
					{VIDEO_STYLE_TEMPLATES.map((t) => (
						<article key={t.id} className={`${cardCls} space-y-3`}>
							<TemplatePreview template={t} />
							<div>
								<p className="text-sm font-semibold">{t.name}</p>
								<p className="mt-0.5 text-xs text-ink-muted">{t.description ?? t.tagline}</p>
								{t.sourceUrl && (
									<a
										href={t.sourceUrl}
										target="_blank"
										rel="noreferrer"
										className="mt-1 inline-flex items-center gap-1 text-[11px] text-accent hover:underline"
									>
										Skill di GitHub <ExternalLink className="size-3" aria-hidden="true" />
									</a>
								)}
							</div>
						</article>
					))}
				</div>
			</div>

			<div>
				<h3 className="mb-3 text-sm font-semibold">Template kamu</h3>
				{custom.length === 0 ? (
					<p className="text-sm text-ink-muted">Belum ada. Tambahkan dari file skill atau GitHub di bawah.</p>
				) : (
					<div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
						{custom.map((c) => (
							<CustomTemplateCard key={c.id} t={c} />
						))}
					</div>
				)}
			</div>

			<div className={`${cardCls} space-y-4`}>
				<div className="flex flex-wrap items-center justify-between gap-3">
					<h3 className="text-sm font-semibold">Tambah template dari skill</h3>
					<div role="tablist" aria-label="Sumber skill" className="flex gap-1 rounded-lg border border-line bg-raised p-1">
						{(
							[
								["upload", "Unggah file", FileUp],
								["github", "Dari GitHub", Github],
							] as const
						).map(([k, label, Icon]) => (
							<button
								key={k}
								type="button"
								role="tab"
								aria-selected={mode === k}
								onClick={() => {
									setMode(k);
									setError(null);
								}}
								className={`inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 text-xs font-medium ${
									mode === k ? "bg-surface text-ink" : "text-ink-muted hover:text-ink"
								}`}
							>
								<Icon className="size-3.5" aria-hidden="true" />
								{label}
							</button>
						))}
					</div>
				</div>

				{mode === "upload" ? (
					<div className="grid gap-3 sm:grid-cols-2">
						<label className="block text-xs sm:col-span-2">
							<span className={labelCls}>File skill (SKILL.md, file .md/.txt, atau .zip berisi folder skill)</span>
							<input
								ref={fileRef}
								type="file"
								multiple
								accept=".md,.mdx,.txt,.zip"
								onChange={(e) => setFiles([...(e.target.files ?? [])])}
								className={`${inputCls} py-2`}
							/>
						</label>
						<label className="block text-xs">
							<span className={labelCls}>Nama template (opsional)</span>
							<input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Diambil dari SKILL.md bila kosong" className={inputCls} />
						</label>
						<label className="block text-xs">
							<span className={labelCls}>Contoh video (opsional, MP4 ≤ 60 MB)</span>
							<input
								ref={exampleRef}
								type="file"
								accept="video/mp4"
								onChange={(e) => setExample(e.target.files?.[0] ?? null)}
								className={`${inputCls} py-2`}
							/>
						</label>
					</div>
				) : (
					<label className="block text-xs">
						<span className={labelCls}>URL repo atau folder GitHub (publik)</span>
						<input
							value={url}
							onChange={(e) => setUrl(e.target.value)}
							placeholder="https://github.com/pemilik/repo  atau  .../tree/main/skills/nama-skill"
							className={inputCls}
						/>
						<span className="mt-1 block text-[11px] text-ink-faint">
							Setiap folder yang punya SKILL.md jadi satu template (maks 10).
						</span>
					</label>
				)}

				<label className="block max-w-xs text-xs">
					<span className={labelCls}>Tampilan render</span>
					<select value={look} onChange={(e) => setLook(e.target.value as TemplateLook | "auto")} className={inputCls}>
						<option value="auto">Otomatis (dari isi skill)</option>
						{(Object.keys(LOOK_LABEL) as TemplateLook[]).map((l) => (
							<option key={l} value={l}>
								{LOOK_LABEL[l]}
							</option>
						))}
					</select>
				</label>

				<p className="text-[11px] text-ink-faint">
					Hanya teks skill yang disimpan dan dipakai AI sebagai arahan. Skrip atau kode di dalam skill tidak dijalankan;
					videonya dirender dengan tampilan yang kamu pilih.
				</p>
				{error && (
					<p role="alert" className="text-xs text-danger-ink">
						{error}
					</p>
				)}
				<div className="flex justify-end">
					<button type="button" onClick={submit} disabled={busy || !canSubmit} className={btnPrimary}>
						{busy ? <Spinner /> : mode === "upload" ? <Upload className="size-4" aria-hidden="true" /> : <Github className="size-4" aria-hidden="true" />}
						{busy ? "Menambahkan…" : "Tambah template"}
					</button>
				</div>
			</div>
		</section>
	);
}

function CustomTemplateCard({ t }: { t: CustomTemplateView }) {
	const s = useSettings();
	const [busy, setBusy] = useState(false);
	const [confirm, setConfirm] = useState(false);
	const exampleRef = useRef<HTMLInputElement>(null);

	const run = async (fn: () => Promise<unknown>, ok: string) => {
		setBusy(true);
		try {
			await fn();
			await reloadVideoTemplates();
			s.say(ok);
		} catch (err) {
			s.say(message(err, "Gagal."), "err");
		} finally {
			setBusy(false);
		}
	};

	return (
		<article className={`${cardCls} space-y-3`}>
			<TemplatePreview template={fromCustom(t)} />
			<div className="space-y-1">
				<p className="text-sm font-semibold">{t.name}</p>
				{t.description && <p className="text-xs text-ink-muted">{t.description}</p>}
				<p className="text-[11px] text-ink-faint">
					{t.source === "github" ? "GitHub" : "File"} · {t.files.length} file · {Math.round(t.skillChars / 100) / 10}k karakter
				</p>
				{t.sourceUrl && (
					<a href={t.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] text-accent hover:underline">
						Sumber <ExternalLink className="size-3" aria-hidden="true" />
					</a>
				)}
			</div>
			<label className="block text-xs">
				<span className={labelCls}>Tampilan render</span>
				<select
					value={t.look}
					disabled={busy}
					onChange={(e) =>
						void run(
							() => api(`/api/v1/templates/${t.id}`, { method: "PATCH", body: { look: e.target.value } }),
							"Tampilan template diubah.",
						)
					}
					className={inputCls}
				>
					{(Object.keys(LOOK_LABEL) as TemplateLook[]).map((l) => (
						<option key={l} value={l}>
							{LOOK_LABEL[l]}
						</option>
					))}
				</select>
			</label>
			<details className="text-xs">
				<summary className="cursor-pointer text-ink-muted">Lihat isi skill</summary>
				<pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-lg border border-line bg-raised p-2 font-sans text-[11px] text-ink-muted">
					{t.skillPreview}
					{t.skillChars > t.skillPreview.length ? "\n…" : ""}
				</pre>
			</details>
			<div className="flex flex-wrap gap-2">
				<input
					ref={exampleRef}
					type="file"
					accept="video/mp4"
					className="hidden"
					onChange={(e) => {
						const f = e.target.files?.[0];
						if (f) void run(() => api(`/api/v1/templates/${t.id}/example`, { method: "PUT", body: f }), "Contoh video disimpan.");
					}}
				/>
				<button type="button" disabled={busy} onClick={() => exampleRef.current?.click()} className={btnGhost}>
					<Upload className="size-4" aria-hidden="true" />
					{t.exampleUrl ? "Ganti contoh video" : "Unggah contoh video"}
				</button>
				{confirm ? (
					<button
						type="button"
						disabled={busy}
						onClick={() => void run(() => api(`/api/v1/templates/${t.id}`, { method: "DELETE" }), "Template dihapus.")}
						className={`${btnGhost} text-danger-ink`}
					>
						Yakin hapus?
					</button>
				) : (
					<button type="button" disabled={busy} onClick={() => setConfirm(true)} className={btnGhost} aria-label={`Hapus ${t.name}`}>
						<Trash2 className="size-4" aria-hidden="true" />
					</button>
				)}
			</div>
		</article>
	);
}

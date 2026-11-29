import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Image as ImageIcon, Loader2, Mic, RotateCw, Save, Sparkles } from "lucide-react";

import { VO_STYLE_TEMPLATES } from "../presets";
import type { ContentItem, VoiceTake } from "../types";
import { VoiceSampleButton, VoiceSampleError } from "./VoiceSampleButton";

// Content Review panels: AI caption, cover frame from the rendered video, and
// voice over takes (style, regenerate, pick one, preview).

const fieldCls =
	"mt-1 w-full rounded-lg border border-line bg-raised px-3 py-2 text-xs text-ink placeholder-ink-faint focus:border-accent focus:outline-none";
const smallBtn =
	"inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line bg-raised px-3 text-xs font-medium text-ink-soft hover:border-line-strong hover:text-ink disabled:opacity-40 cursor-pointer";

const clock = (sec: number) => {
	const m = Math.floor(sec / 60);
	const s = sec - m * 60;
	return `${String(m).padStart(2, "0")}:${s.toFixed(1).padStart(4, "0")}`;
};

type ScriptDraft = { hook: string; body: string; cta: string };

/**
 * The item's script: edit and save it, or rewrite it with the AI using a
 * prompt. A changed script waits for approval; approving it makes the
 * storyboard, voice over and video again (the old video stays until then).
 */
export function ScriptPanel({
	item,
	busy,
	onSave,
	onRegenerate,
	onApproveAndRebuild,
}: {
	item: ContentItem;
	busy: boolean;
	onSave: (id: string, script: ScriptDraft) => Promise<string | null>;
	onRegenerate: (id: string, prompt?: string) => void;
	onApproveAndRebuild: (id: string) => void;
}) {
	const script = item.script ?? null;
	const fromServer = (): ScriptDraft => ({ hook: script?.hook ?? "", body: script?.body ?? "", cta: script?.cta ?? "" });
	const [draft, setDraft] = useState<ScriptDraft>(fromServer);
	const [prompt, setPrompt] = useState("");
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);
	// A new version from the server (saved, or rewritten by the AI) replaces the draft.
	useEffect(() => {
		setDraft(fromServer());
		setError(null);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [script?.version]);

	const writing = item.activeKind === "script";
	const working = Boolean(item.activeKind);
	const dirty = Boolean(script) && (draft.hook !== script!.hook || draft.body !== script!.body || draft.cta !== script!.cta);
	const waiting = item.status === "script_review" && !item.scriptApproved;
	const stale = waiting && Boolean(item.renderedMp4);
	const set = (k: keyof ScriptDraft) => (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [k]: e.target.value }));
	const save = async () => {
		setSaving(true);
		setError(await onSave(item.id, { hook: draft.hook.trim(), body: draft.body.trim(), cta: draft.cta.trim() }));
		setSaving(false);
	};

	if (!script && !writing)
		return (
			<div>
				<p className="text-[11px] font-medium text-ink-muted">Naskah</p>
				<p className="mt-1 text-xs text-ink-muted">Belum ada naskah untuk item ini.</p>
			</div>
		);

	const disabled = busy || working || saving;
	return (
		<details open className="group rounded-lg border border-line bg-raised/40 p-3">
			<summary className="flex cursor-pointer list-none items-center justify-between gap-2">
				<span className="text-[11px] font-medium text-ink-muted">
					Naskah{script ? ` · versi ${script.version}` : ""}
					{script ? (script.approved ? " · disetujui" : " · menunggu persetujuan") : ""}
				</span>
				<ChevronDown className="size-3.5 text-ink-muted transition-transform group-open:rotate-180" aria-hidden="true" />
			</summary>

			<div className="mt-3 space-y-3">
				{writing && (
					<p role="status" className="flex items-center gap-2 text-xs text-accent">
						<Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
						AI sedang menulis ulang naskah…
					</p>
				)}
				{stale && !writing && (
					<div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
						<span className="min-w-[200px] flex-1">
							Naskah berubah. Video ini masih dari naskah lama, jadi belum bisa dipublish sampai dibuat ulang.
						</span>
						<button
							type="button"
							disabled={disabled || dirty}
							title={dirty ? "Simpan perubahan dulu." : undefined}
							onClick={() => onApproveAndRebuild(item.id)}
							className="min-h-8 rounded-md border border-amber-300/60 bg-raised px-3 text-[11px] font-semibold text-ink disabled:opacity-40 cursor-pointer"
						>
							Setujui &amp; buat ulang video
						</button>
					</div>
				)}

				<label className="block">
					<span className="text-[11px] font-medium text-ink-muted">Hook</span>
					<input value={draft.hook} onChange={set("hook")} disabled={disabled} maxLength={300} className={fieldCls} />
				</label>
				<label className="block">
					<span className="text-[11px] font-medium text-ink-muted">Isi narasi</span>
					<textarea
						value={draft.body}
						onChange={set("body")}
						disabled={disabled}
						rows={6}
						maxLength={4000}
						className={`${fieldCls} resize-y leading-relaxed`}
					/>
				</label>
				<label className="block">
					<span className="text-[11px] font-medium text-ink-muted">CTA</span>
					<input value={draft.cta} onChange={set("cta")} disabled={disabled} maxLength={300} className={fieldCls} />
				</label>
				{error && (
					<p role="alert" className="text-[11px] text-danger-ink">
						{error}
					</p>
				)}
				<div className="flex flex-wrap items-center justify-end gap-2">
					{dirty && (
						<button type="button" disabled={saving} onClick={() => setDraft(fromServer())} className={smallBtn}>
							Batal
						</button>
					)}
					<button
						type="button"
						disabled={disabled || !dirty || !draft.hook.trim() || !draft.body.trim() || !draft.cta.trim()}
						onClick={save}
						className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-accent-strong px-3 text-xs font-semibold text-white hover:bg-accent-deep disabled:opacity-40 cursor-pointer"
					>
						{saving ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <Save className="size-3.5" aria-hidden="true" />}
						Simpan naskah
					</button>
				</div>

				<div className="border-t border-line pt-3">
					<label htmlFor={`script-prompt-${item.id}`} className="text-[11px] font-medium text-ink-muted">
						Prompt untuk generate ulang
					</label>
					<div className="mt-1 flex flex-col gap-2 sm:flex-row">
						<textarea
							id={`script-prompt-${item.id}`}
							value={prompt}
							onChange={(e) => setPrompt(e.target.value)}
							disabled={disabled}
							rows={2}
							maxLength={1000}
							placeholder="Contoh: buat hook lebih mengejutkan, tambahkan fakta tahun 1961, durasi 30 detik, gaya bercerita santai"
							className={`${fieldCls} mt-0 flex-1 resize-y`}
						/>
						<button
							type="button"
							disabled={disabled}
							onClick={() => {
								onRegenerate(item.id, prompt.trim() || undefined);
								setPrompt("");
							}}
							title={dirty ? "Perubahan yang belum disimpan akan diganti naskah baru." : undefined}
							className={`${smallBtn} sm:self-start`}
						>
							{writing ? (
								<Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
							) : (
								<Sparkles className="size-3.5" aria-hidden="true" />
							)}
							Generate ulang naskah
						</button>
					</div>
					<p className="mt-1 text-[11px] text-ink-faint">
						Naskah baru menunggu persetujuanmu. Video yang ada tetap tersimpan sampai kamu membuat ulang.
					</p>
				</div>
			</div>
		</details>
	);
}

/** Caption textarea with "Generate caption" (AI, replaces the text and hashtags). */
export function CaptionField({
	item,
	onChange,
	onGenerate,
}: {
	item: ContentItem;
	onChange: (caption: string) => void;
	onGenerate: (id: string) => Promise<string | null>;
}) {
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const generate = async () => {
		setBusy(true);
		setError(null);
		setError(await onGenerate(item.id));
		setBusy(false);
	};
	return (
		<div>
			<div className="flex flex-wrap items-center justify-between gap-2">
				<label htmlFor={`caption-${item.id}`} className="text-[11px] font-medium text-ink-muted">
					Caption
				</label>
				<button type="button" onClick={generate} disabled={busy} className={smallBtn}>
					{busy ? (
						<Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
					) : (
						<Sparkles className="size-3.5" aria-hidden="true" />
					)}
					{busy ? "Membuat caption…" : item.publishKit.captionCopy ? "Generate ulang caption" : "Generate caption"}
				</button>
			</div>
			<textarea
				id={`caption-${item.id}`}
				value={item.publishKit.captionCopy}
				onChange={(e) => onChange(e.target.value)}
				rows={3}
				disabled={busy}
				placeholder="Tulis caption, atau tekan Generate caption."
				className={`${fieldCls} resize-y`}
			/>
			{error && (
				<p role="alert" className="mt-1 text-[11px] text-danger-ink">
					{error}
				</p>
			)}
		</div>
	);
}

/** Cover = one frame of the rendered video, picked with a slider. Sent to TikTok and Instagram as the cover time. */
export function CoverPicker({
	item,
	onSet,
}: {
	item: ContentItem;
	onSet: (id: string, sec: number | null) => void;
}) {
	const url = item.renderedMp4?.mp4Url;
	const ref = useRef<HTMLVideoElement>(null);
	const [duration, setDuration] = useState(item.renderedMp4?.durationSec ?? 0);
	const [t, setT] = useState(item.coverTimeSec ?? 0);
	useEffect(() => setT(item.coverTimeSec ?? 0), [item.coverTimeSec]);
	useEffect(() => {
		const v = ref.current;
		if (v && Math.abs(v.currentTime - t) > 0.04) v.currentTime = t;
	}, [t]);

	if (!url)
		return (
			<div>
				<p className="text-[11px] font-medium text-ink-muted">Cover</p>
				<p className="mt-1 text-xs text-ink-muted">Cover dipilih dari video setelah selesai dirender.</p>
			</div>
		);
	const chosen = item.coverTimeSec;
	const dirty = chosen === null || chosen === undefined ? t > 0 : Math.abs(chosen - t) > 0.04;
	return (
		<div>
			<p className="text-[11px] font-medium text-ink-muted">Cover (frame dari video)</p>
			<div className="mt-1.5 flex flex-wrap items-start gap-3">
				<div className="relative aspect-[9/16] w-20 shrink-0 overflow-hidden rounded-lg border border-line bg-black">
					<video
						ref={ref}
						src={url}
						muted
						playsInline
						preload="auto"
						aria-label="Frame cover"
						onLoadedMetadata={(e) => {
							const d = e.currentTarget.duration;
							if (Number.isFinite(d) && d > 0) setDuration(d);
							e.currentTarget.currentTime = t;
						}}
						className="size-full object-cover"
					/>
				</div>
				<div className="min-w-[180px] flex-1 space-y-2">
					<label className="block">
						<span className="sr-only">Waktu frame cover</span>
						<input
							type="range"
							min={0}
							max={Math.max(0.1, duration - 0.05)}
							step={0.1}
							value={Math.min(t, Math.max(0.1, duration - 0.05))}
							onChange={(e) => setT(Number(e.target.value))}
							className="w-full accent-accent"
						/>
					</label>
					<p className="font-mono text-[11px] tabular-nums text-ink-muted">
						{clock(t)} / {clock(duration)}
						{chosen !== null && chosen !== undefined ? ` · cover sekarang ${clock(chosen)}` : " · belum dipilih (frame pertama)"}
					</p>
					<div className="flex flex-wrap gap-2">
						<button type="button" disabled={!dirty} onClick={() => onSet(item.id, t)} className={smallBtn}>
							<ImageIcon className="size-3.5" aria-hidden="true" />
							Pakai frame ini
						</button>
						{chosen !== null && chosen !== undefined && (
							<button type="button" onClick={() => onSet(item.id, null)} className={smallBtn}>
								Reset
							</button>
						)}
					</div>
					<p className="text-[11px] text-ink-faint">Dipakai sebagai cover di TikTok dan Instagram Reels.</p>
				</div>
			</div>
		</div>
	);
}

/** Voice style picker button, regenerate, and the list of finished takes. */
export function VoiceOverPanel({
	item,
	busy,
	voiceNameOf,
	onOpenVoiceStyle,
	onRegenerate,
	onSelect,
	onRerender,
}: {
	item: ContentItem;
	busy: boolean;
	voiceNameOf: (voiceId: string) => string | undefined;
	onOpenVoiceStyle: (item: ContentItem) => void;
	onRegenerate: (id: string) => void;
	onSelect: (id: string, takeId: string) => void;
	onRerender: (id: string) => void;
}) {
	const vo = VO_STYLE_TEMPLATES.find((v) => v.id === item.voStyleId) ?? VO_STYLE_TEMPLATES[0];
	const takes: VoiceTake[] = item.voiceTakes ?? [];
	const working = Boolean(item.activeKind);
	const voicing = item.activeKind === "voice";
	const voiceLabel = (item.elevenLabsVoiceId && voiceNameOf(item.elevenLabsVoiceId)) || item.voiceName || "Suara Indonesia pertama di akunmu";
	const needsRender =
		Boolean(item.renderedMp4) && Boolean(item.selectedVoiceTakeId) && item.selectedVoiceTakeId !== item.videoVoiceTakeId;
	const canVoice = item.scenes.length > 0;

	return (
		<div className="space-y-2">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<p className="text-[11px] font-medium text-ink-muted">Voice over</p>
				<div className="flex flex-wrap gap-2">
					<button
						type="button"
						disabled={busy || working}
						onClick={() => onOpenVoiceStyle(item)}
						aria-label={`Voice style untuk ${item.title}`}
						className={smallBtn}
					>
						<Mic className="size-3.5" aria-hidden="true" />
						<span className="max-w-[220px] truncate">
							{vo.name} · {voiceLabel}
						</span>
						<ChevronDown className="size-3 text-ink-muted" aria-hidden="true" />
					</button>
					<button
						type="button"
						disabled={busy || working || !canVoice}
						onClick={() => onRegenerate(item.id)}
						className={smallBtn}
						title={canVoice ? undefined : "Susun storyboard dulu."}
					>
						{voicing ? (
							<Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
						) : (
							<RotateCw className="size-3.5" aria-hidden="true" />
						)}
						{voicing ? "Membuat voice over…" : takes.length ? "Regenerate voice over" : "Buat voice over"}
					</button>
				</div>
			</div>

			{takes.length === 0 ? (
				<p className="text-xs text-ink-muted">
					{voicing ? "Voice over sedang dibuat…" : "Belum ada voice over. Pilih voice style, lalu buat voice over."}
				</p>
			) : (
				<ul aria-label="Voice over yang sudah jadi" className="space-y-1.5">
					{takes.map((take, i) => {
						const selected = take.id === item.selectedVoiceTakeId;
						const inVideo = take.id === item.videoVoiceTakeId;
						const style = VO_STYLE_TEMPLATES.find((v) => v.id === take.voStyleId);
						return (
							<li
								key={take.id}
								className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 ${
									selected ? "border-accent bg-accent/10" : "border-line bg-raised"
								}`}
							>
								<VoiceSampleButton
									voiceId={take.id}
									name={`voice over ${takes.length - i}`}
									previewUrl={take.url}
									className="size-8"
								/>
								<div className="min-w-0 flex-1">
									<p className="truncate text-xs font-semibold text-ink">
										Take {takes.length - i} · {take.voiceName ?? "Suara"}
										{style ? ` · ${style.name}` : ""}
									</p>
									<p className="font-mono text-[11px] tabular-nums text-ink-muted">
										{take.durationSec.toFixed(1)} dtk ·{" "}
										{new Date(take.createdAt).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" })}
										{inVideo ? " · ada di video" : ""}
									</p>
									<VoiceSampleError voiceId={take.id} />
								</div>
								{selected ? (
									<span className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent">
										<Check className="size-3.5" aria-hidden="true" />
										Dipilih
									</span>
								) : (
									<button
										type="button"
										disabled={busy || working}
										onClick={() => onSelect(item.id, take.id)}
										className="min-h-8 rounded-md border border-line bg-surface px-2.5 text-[11px] font-medium text-ink-soft hover:text-ink disabled:opacity-40 cursor-pointer"
									>
										Pilih
									</button>
								)}
							</li>
						);
					})}
				</ul>
			)}

			{needsRender && (
				<div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
					<span className="flex-1 min-w-[180px]">Video masih memakai voice over lain. Render ulang untuk memakai pilihanmu.</span>
					<button
						type="button"
						disabled={busy || working}
						onClick={() => onRerender(item.id)}
						className="min-h-8 rounded-md border border-amber-300/60 bg-raised px-3 text-[11px] font-semibold text-ink disabled:opacity-40 cursor-pointer"
					>
						Render ulang
					</button>
				</div>
			)}
		</div>
	);
}

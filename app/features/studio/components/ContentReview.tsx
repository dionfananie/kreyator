import { useEffect, useMemo, useState } from "react";
import {
	CalendarDays,
	Check,
	CheckCircle2,
	Clock,
	Loader2,
	RotateCw,
	Send,
	X,
} from "lucide-react";

import { VO_STYLE_TEMPLATES } from "../presets";
import { getSceneTimelineLayout } from "../timeline";
import type { ContentItem, ContentItemStatus, PublishKit } from "../types";
import { RenderedPreview } from "./RenderedPreview";
import { CaptionField, CoverPicker, ScriptPanel, VoiceOverPanel } from "./ReviewPanels";
import { ScheduleDialog, formatSchedule } from "./ScheduleDialog";
import { allVideoTemplates, useVideoTemplates } from "../video-templates";

type Filter = "all" | "rendered" | "scheduled" | "published";

const STATUS_LABELS: Record<ContentItemStatus, string> = {
	queued: "Idea Queued",
	script_review: "Script Review",
	storyboard_ready: "Storyboard Ready",
	voiceover_ready: "Voiceover Ready",
	rendered: "MP4 Ready",
	scheduled: "Scheduled",
	published: "Published",
	error: "Needs Attention",
};

const STATUS_RANK: Record<ContentItemStatus, number> = {
	rendered: 0,
	scheduled: 1,
	published: 2,
	queued: 3,
	script_review: 3,
	storyboard_ready: 4,
	voiceover_ready: 5,
	error: 6,
};

const PLATFORM_LABEL: Record<string, string> = {
	tiktok: "TikTok",
	reels: "Reels",
	both: "TikTok + Reels",
};

interface ContentReviewProps {
	items: ContentItem[];
	busy: boolean;
	onUpdatePublishKit: (id: string, patch: Partial<PublishKit>) => void;
	onToggleApprove: (id: string) => void;
	onPublishItem: (id: string) => void;
	onPublishItems: (ids: string[]) => void;
	onSchedulePublish: (id: string, iso: string) => void;
	onSchedulePublishItems: (ids: string[], iso: string) => void;
	onRequestChanges: (id: string) => void;
	onGoToDashboard: () => void;
	/** Item opened from the Workflow Overview: shown even without an MP4, scrolled to and highlighted. */
	focusId?: string | null;
	onGenerateCaption: (id: string) => Promise<string | null>;
	onSaveScript: (id: string, script: { hook: string; body: string; cta: string }) => Promise<string | null>;
	onRewriteScript: (id: string, prompt?: string) => void;
	onApproveAndRebuild: (id: string) => void;
	onSetCoverTime: (id: string, sec: number | null) => void;
	onOpenVoiceStyle: (item: ContentItem) => void;
	onRegenerateVoice: (id: string) => void;
	onSelectVoiceTake: (id: string, takeId: string) => void;
	onRerender: (id: string) => void;
	voiceNameOf: (voiceId: string) => string | undefined;
}

function HashtagEditor({
	hashtags,
	onChange,
}: {
	hashtags: string[];
	onChange: (tags: string[]) => void;
}) {
	const [draft, setDraft] = useState("");

	const add = () => {
		const tag = `#${draft.trim().replace(/^#/, "").trim()}`;
		if (tag.length > 1 && !hashtags.includes(tag)) {
			onChange([...hashtags, tag]);
		}
		setDraft("");
	};

	return (
		<div className="space-y-1.5">
			<div className="flex flex-wrap items-center gap-1.5">
				{hashtags.map((tag) => (
					<span
						key={tag}
						className="inline-flex items-center gap-1 rounded border border-line bg-raised px-2 py-0.5 text-[11px] text-ink-soft"
					>
						{tag}
						<button
							type="button"
							aria-label={`Remove ${tag}`}
							onClick={() => onChange(hashtags.filter((t) => t !== tag))}
							className="text-ink-muted hover:text-danger-ink cursor-pointer"
						>
							<X className="size-3" aria-hidden="true" />
						</button>
					</span>
				))}
			</div>
			<div className="flex items-center gap-1.5">
				<input
					type="text"
					value={draft}
					onChange={(e) => setDraft(e.target.value)}
					onKeyDown={(e) => {
						if (e.key === "Enter") {
							e.preventDefault();
							add();
						}
					}}
					placeholder="Add hashtag, press Enter"
					className="min-w-0 flex-1 rounded-lg border border-line bg-raised px-2.5 py-1 text-[11px] text-ink placeholder-ink-faint focus:border-accent focus:outline-none"
				/>
				<button
					type="button"
					onClick={add}
					className="rounded-lg border border-line bg-raised px-2.5 py-1 text-[11px] font-medium text-ink-soft hover:text-ink cursor-pointer"
				>
					Add
				</button>
			</div>
		</div>
	);
}

/** A finished, current video with nothing running: the only state the server lets publish. */
const publishable = (item: ContentItem) =>
	Boolean(item.renderedMp4) && !item.activeKind && (item.status === "rendered" || item.status === "scheduled");

function notPublishableReason(item: ContentItem) {
	if (item.status === "published") return "Sudah dipublish.";
	if (item.activeKind) return "Tunggu proses yang sedang berjalan selesai.";
	if (item.status === "script_review") return "Naskah berubah: setujui dan buat ulang videonya dulu.";
	return "Render videonya dulu.";
}

function StatusChip({ status }: { status: ContentItemStatus }) {
	const styles: Record<string, string> = {
		published: "border-accent/40 bg-accent/10 text-accent",
		scheduled: "border-violet-500/40 bg-violet-500/10 text-violet-300",
		rendered: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
	};
	return (
		<span
			className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
				styles[status] ?? "border-line-strong/40 bg-raised text-ink-soft"
			}`}
		>
			{status === "published" && <CheckCircle2 className="size-3.5" aria-hidden="true" />}
			{status === "scheduled" && <Clock className="size-3.5" aria-hidden="true" />}
			{status === "rendered" && <CheckCircle2 className="size-3.5" aria-hidden="true" />}
			{STATUS_LABELS[status]}
		</span>
	);
}

export function ContentReview({
	items,
	busy,
	onUpdatePublishKit,
	onToggleApprove,
	onPublishItem,
	onPublishItems,
	onSchedulePublish,
	onSchedulePublishItems,
	onRequestChanges,
	onGoToDashboard,
	focusId = null,
	onGenerateCaption,
	onSaveScript,
	onRewriteScript,
	onApproveAndRebuild,
	onSetCoverTime,
	onOpenVoiceStyle,
	onRegenerateVoice,
	onSelectVoiceTake,
	onRerender,
	voiceNameOf,
}: ContentReviewProps) {
	const [filter, setFilter] = useState<Filter>("all");
	useVideoTemplates();
	const focusItem = focusId ? items.find((i) => i.id === focusId) ?? null : null;

	// Show the opened item even when another filter was active, then bring it into view.
	useEffect(() => {
		if (!focusId) return;
		setFilter("all");
		const t = setTimeout(() => {
			document
				.getElementById(`review-${focusId}`)
				?.scrollIntoView({ behavior: "smooth", block: "center" });
		}, 60);
		return () => clearTimeout(t);
	}, [focusId]);
	const [selected, setSelected] = useState<Set<string>>(new Set());
	const [scheduleTarget, setScheduleTarget] = useState<{
		ids: string[];
		initial: string;
		title: string;
	} | null>(null);

	const reviewable = useMemo(
() => items.filter((i) => i.renderedMp4 !== null || i.activeKind === "render" || i.id === focusId),
		[items, focusId],
	);

	useEffect(() => {
		const validIds = new Set(reviewable.map((i) => i.id));
		setSelected((prev) => {
			let changed = false;
			const next = new Set<string>();
			prev.forEach((id) => {
				if (validIds.has(id)) next.add(id);
				else changed = true;
			});
			return changed ? next : prev;
		});
	}, [reviewable]);

	const counts = useMemo(
		() => ({
			all: reviewable.length,
			rendered: reviewable.filter((i) => i.status === "rendered").length,
			scheduled: reviewable.filter((i) => i.status === "scheduled").length,
			published: reviewable.filter((i) => i.status === "published").length,
		}),
		[reviewable],
	);

	const filtered = useMemo(() => {
		const list =
			filter === "all" ? reviewable : reviewable.filter((i) => i.status === filter);
		return [...list].sort(
			(a, b) =>
				STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
				a.title.localeCompare(b.title),
		);
	}, [reviewable, filter]);

	const selectedIds = useMemo(
		() => filtered.filter((i) => selected.has(i.id)).map((i) => i.id),
		[filtered, selected],
	);

	const toggleSelect = (id: string) =>
		setSelected((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});

	const allFilteredSelected =
		filtered.length > 0 && filtered.every((i) => selected.has(i.id));

	const toggleSelectAll = () =>
		setSelected((prev) => {
			const next = new Set(prev);
			if (allFilteredSelected) filtered.forEach((i) => next.delete(i.id));
			else filtered.forEach((i) => next.add(i.id));
			return next;
		});

	return (
		<section
			aria-label="Content Review"
			className="flex-1 min-w-0 bg-canvas overflow-y-auto"
		>
			<div className="max-w-[1380px] mx-auto p-6 space-y-6">
				{/* Header */}
				<div className="border-b border-line pb-5">
					<div className="flex flex-wrap items-end justify-between gap-4">
						<div>
							<h1 className="font-display text-2xl font-bold tracking-tight text-ink">
								Content Review
							</h1>
							<p className="text-sm text-ink-muted mt-1 max-w-2xl">
								Review the rendered videos, captions, and covers before you
								approve and publish them to your channels.
							</p>
						</div>
						{reviewable.length > 0 && (
							<button
								type="button"
								onClick={onGoToDashboard}
								className="inline-flex min-h-11 items-center gap-2 px-4 rounded-lg border border-line bg-raised text-sm font-medium text-ink-soft hover:text-ink cursor-pointer"
							>
								View pipeline
							</button>
						)}
					</div>
				</div>

				{/* Filter */}
				{reviewable.length > 0 && (
					<div
						role="group"
						aria-label="Filter review queue"
						className="grid grid-cols-2 sm:grid-cols-4 gap-3"
					>
						{(
							[
								{ id: "all", label: "All reviewed", count: counts.all },
								{ id: "rendered", label: "Ready to review", count: counts.rendered },
								{ id: "scheduled", label: "Scheduled", count: counts.scheduled },
								{ id: "published", label: "Published", count: counts.published },
							] as const
						).map((chip) => {
							const active = filter === chip.id;
							return (
								<button
									key={chip.id}
									type="button"
									aria-pressed={active}
									onClick={() => setFilter(chip.id)}
									className={`min-h-11 p-3 rounded-xl border text-left transition-colors cursor-pointer ${
										active
											? "border-accent bg-raised"
											: "border-line bg-surface hover:border-line-strong"
									}`}
								>
									<p className="text-xs font-medium text-ink-muted truncate">
										{chip.label}
									</p>
									<p className="font-display text-xl font-bold tabular-nums mt-1 text-ink">
										{chip.count}
									</p>
								</button>
							);
						})}
					</div>
				)}

				{/* Bulk bar */}
				{filtered.length > 0 && (
					<div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3">
						<div className="flex items-center gap-2.5">
							<input
								type="checkbox"
								aria-label="Select all visible items"
								checked={allFilteredSelected}
								onChange={toggleSelectAll}
								className="rounded border-line-strong bg-raised accent-accent cursor-pointer"
							/>
							<span className="text-xs font-medium text-ink-soft tabular-nums">
								{selectedIds.length} selected
							</span>
						</div>
						<div className="flex flex-wrap items-center gap-2">
							<button
								type="button"
								disabled={busy || selectedIds.length === 0}
								onClick={() => onPublishItems(selectedIds)}
								className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-accent-strong hover:bg-accent-deep disabled:opacity-40 px-4 text-sm font-semibold text-white transition-colors cursor-pointer"
							>
								<Send className="size-4" aria-hidden="true" />
								Approve &amp; publish
							</button>
							<button
								type="button"
								disabled={busy || selectedIds.length === 0}
								onClick={() =>
									setScheduleTarget({
										ids: selectedIds,
										initial:
											items.find((i) => i.id === selectedIds[0])?.publishSettings
												.scheduledAt ?? "",
										title: `Schedule ${selectedIds.length} selected`,
									})
								}
								className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line bg-raised hover:border-line-strong disabled:opacity-40 px-4 text-sm font-medium text-ink-soft cursor-pointer"
							>
								<CalendarDays className="size-4" aria-hidden="true" />
								Schedule
							</button>
						</div>
					</div>
				)}

				{focusItem && !focusItem.renderedMp4 && (
					<div
						role="status"
						className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-100"
					>
						<span className="flex-1 min-w-[220px]">
							<b>{focusItem.title}</b> belum punya video.{" "}
							{focusItem.activeStep
								? `Sedang diproses: ${focusItem.activeStep.toLowerCase()}.`
								: focusItem.status === "script_review" && !focusItem.scriptApproved
									? "Naskahnya menunggu persetujuan di Workflow Overview."
									: "Lanjutkan sampai render di Workflow Overview, lalu videonya muncul di sini."}
						</span>
						<button
							type="button"
							onClick={onGoToDashboard}
							className="inline-flex min-h-9 items-center rounded-md border border-amber-300/60 bg-raised px-3 text-xs font-semibold text-ink hover:border-amber-200 cursor-pointer"
						>
							Ke Workflow Overview
						</button>
					</div>
				)}

				{filtered.length === 0 ? (
					<div className="rounded-xl border border-line bg-surface p-12 text-center space-y-3">
						<p className="text-sm font-medium text-ink-soft">
							{reviewable.length === 0
								? "Nothing to review yet"
								: "No items match this filter"}
						</p>
						<p className="text-xs text-ink-muted max-w-md mx-auto">
							{reviewable.length === 0
								? "Run the pipeline on the dashboard to build and render videos. Rendered videos appear here for review before publishing."
								: "Pick another filter above."}
						</p>
						{reviewable.length === 0 && (
							<button
								type="button"
								onClick={onGoToDashboard}
								className="inline-flex min-h-11 items-center rounded-lg bg-accent-strong hover:bg-accent-deep px-4 text-xs font-semibold text-white cursor-pointer"
							>
								Open pipeline
							</button>
						)}
					</div>
				) : (
					<div className="space-y-4">
						{filtered.map((item) => {
							const template =
								allVideoTemplates().find((s) => s.id === item.styleId) ??
								allVideoTemplates()[0];
							const vo =
								VO_STYLE_TEMPLATES.find((v) => v.id === item.voStyleId) ??
								VO_STYLE_TEMPLATES[0];
							const durationSec =
								item.scenes.length > 0
									? getSceneTimelineLayout(item.scenes).totalDurationSec
									: item.targetDurationSec;
							const isChecked = selected.has(item.id);

							return (
								<article
									key={item.id}
									id={`review-${item.id}`}
									aria-current={item.id === focusId ? "true" : undefined}
									className={`scroll-mt-24 rounded-xl border bg-surface overflow-hidden transition-colors ${
										item.id === focusId
											? "border-accent ring-2 ring-accent/40"
											: isChecked
												? "border-accent"
												: "border-line"
									}`}
								>
									<div className="flex flex-col lg:flex-row">
										{/* Preview column */}
<div className="w-full lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-line bg-raised p-4">
<div className="mx-auto max-w-[224px]">
												<RenderedPreview item={item} template={template} />
												<p className="mt-2 text-center font-mono text-[11px] tabular-nums text-ink-muted">
													{durationSec.toFixed(1)}s · 1080p · {template.name}
												</p>
											</div>
										</div>

										{/* Details column */}
										<div className="flex-1 min-w-0 p-4 space-y-4">
											<div className="flex flex-wrap items-start justify-between gap-3">
												<div className="min-w-0">
													<div className="flex flex-wrap items-center gap-2">
														<input
															type="checkbox"
															aria-label={`Select ${item.title}`}
															checked={isChecked}
															onChange={() => toggleSelect(item.id)}
															className="rounded border-line-strong bg-raised accent-accent cursor-pointer"
														/>
														<h2 className="font-display text-base font-semibold text-ink truncate">
															{item.title}
														</h2>
														<span className="rounded border border-line bg-raised px-1.5 py-0.5 text-[11px] font-mono text-ink-soft">
															{PLATFORM_LABEL[item.platform] ?? item.platform}
														</span>
													</div>
													<p className="mt-1 text-xs text-ink-muted truncate">
														“{item.hookLine}”
													</p>
													<p className="mt-1 text-[11px] font-mono text-ink-faint">
{template.name} · {vo.name}
														{item.voiceName ? ` · ${item.voiceName}` : ""}
													</p>
												</div>
												<div className="flex items-center gap-2">
													{item.activeKind === "render" || item.activeKind === "voice" ? (
														<span className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/10 px-2.5 py-1 text-[11px] font-medium text-accent">
															<Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
															{item.activeKind === "render" ? "Merender…" : "Membuat voice over…"}
														</span>
													) : (
														<StatusChip status={item.status} />
													)}
												</div>
											</div>

											<ScriptPanel
												item={item}
												busy={busy}
												onSave={onSaveScript}
												onRegenerate={onRewriteScript}
												onApproveAndRebuild={onApproveAndRebuild}
											/>

											<CaptionField
												item={item}
												onChange={(captionCopy) => onUpdatePublishKit(item.id, { captionCopy })}
												onGenerate={onGenerateCaption}
											/>

											<div>
												<p className="text-[11px] font-medium text-ink-muted">Hashtags</p>
												<HashtagEditor
													hashtags={item.publishKit.hashtags}
													onChange={(tags) => onUpdatePublishKit(item.id, { hashtags: tags })}
												/>
											</div>

											<div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
												<VoiceOverPanel
													item={item}
													busy={busy}
													voiceNameOf={voiceNameOf}
													onOpenVoiceStyle={onOpenVoiceStyle}
													onRegenerate={onRegenerateVoice}
													onSelect={onSelectVoiceTake}
													onRerender={onRerender}
												/>
												<CoverPicker item={item} onSet={onSetCoverTime} />
											</div>

											{/* Actions */}
											<div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
												<div className="flex flex-wrap items-center gap-2">
													<button
														type="button"
														aria-pressed={item.approved}
														onClick={() => onToggleApprove(item.id)}
														className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors cursor-pointer ${
															item.approved
																? "border-emerald-500 bg-emerald-500/15 text-emerald-300"
																: "border-line bg-raised text-ink-soft hover:text-ink"
														}`}
													>
														<Check className="size-3.5" aria-hidden="true" />
														{item.approved ? "Approved" : "Approve"}
													</button>

													<button
														type="button"
														disabled={busy}
														onClick={() => onRequestChanges(item.id)}
														className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line bg-raised hover:border-line-strong disabled:opacity-40 px-3 text-xs font-medium text-ink-soft cursor-pointer"
													>
														<RotateCw className="size-3.5" aria-hidden="true" />
														Regenerate
													</button>
												</div>

												<div className="flex flex-wrap items-center gap-2">
													{item.status === "scheduled" && (
														<span className="inline-flex items-center gap-1.5 font-mono text-[11px] tabular-nums text-violet-300">
															<CalendarDays className="size-3.5" aria-hidden="true" />
															{formatSchedule(item.publishSettings.scheduledAt)}
														</span>
													)}
													<button
														type="button"
														disabled={busy || !publishable(item)}
														title={publishable(item) ? undefined : notPublishableReason(item)}
														onClick={() =>
															setScheduleTarget({
																ids: [item.id],
																initial: item.publishSettings.scheduledAt,
																title: "Schedule post",
															})
														}
														className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line bg-raised hover:border-line-strong disabled:opacity-40 px-3 text-xs font-medium text-ink-soft cursor-pointer"
													>
														<CalendarDays className="size-3.5" aria-hidden="true" />
														Schedule
													</button>
													<button
														type="button"
														disabled={busy || !publishable(item)}
														title={publishable(item) ? undefined : notPublishableReason(item)}
														onClick={() => onPublishItem(item.id)}
														className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-accent-strong hover:bg-accent-deep disabled:opacity-40 px-4 text-xs font-semibold text-white transition-colors cursor-pointer"
													>
														{busy ? (
															<Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
														) : (
															<Send className="size-3.5" aria-hidden="true" />
														)}
														{item.status === "published"
															? "Published"
															: "Publish now"}
													</button>
												</div>
											</div>
										</div>
									</div>
								</article>
							);
						})}
					</div>
				)}
			</div>

			{scheduleTarget && (
				<ScheduleDialog
					title={scheduleTarget.title}
					initial={scheduleTarget.initial}
					onClose={() => setScheduleTarget(null)}
					onApply={(iso) => {
						if (scheduleTarget.ids.length === 1) {
							onSchedulePublish(scheduleTarget.ids[0], iso);
						} else {
							onSchedulePublishItems(scheduleTarget.ids, iso);
						}
						setScheduleTarget(null);
					}}
				/>
			)}
		</section>
	);
}

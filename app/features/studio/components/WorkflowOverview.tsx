import { useEffect, useMemo, useState } from "react";
import {
	AlertCircle,
	Check,
	CalendarDays,
	CheckCircle2,
	ChevronDown,
	Clapperboard,
	Clock,
	Loader2,
	Mic,
	Play,
	Plus,
	RotateCw,
	Square,
	Trash2,
} from "lucide-react";
import {
	VO_STYLE_TEMPLATES,
} from "../presets";
import { getSceneTimelineLayout } from "../timeline";
import { ScheduleDialog, formatSchedule } from "./ScheduleDialog";
import type {
	BatchActionKind,
	ContentItem,
	ContentItemStatus,
	ElevenLabsVoice,
	PublishSettings,
	StylePreviewRequest,
} from "../types";
import { allVideoTemplates, useVideoTemplates } from "../video-templates";

interface WorkflowOverviewProps {
	items: ContentItem[];
	runningBatch: BatchActionKind;
	defaultVoStyleId: string;
	elevenLabsVoices: ElevenLabsVoice[];
	onDefaultVoStyleChange: (
		voStyleId: string,
		elevenLabsVoiceId?: string,
		elevenLabsVoiceName?: string,
	) => void;
	onToggleApprove: (id: string) => void;
	onRemoveItem: (id: string) => void;
	onChangeItemStyle: (itemId: string, styleId: string) => void;
	onChangeItemVoStyle: (
		itemId: string,
		voStyleId: string,
		elevenLabsVoiceId?: string,
		elevenLabsVoiceName?: string,
	) => void;
	onApplyBulkStyles: (
		itemIds: string[],
		styleId: string | null,
		voStyleId: string | null,
		elevenLabsVoiceId?: string,
		elevenLabsVoiceName?: string,
	) => void;
	onUpdatePublishSettings: (
		itemId: string,
		patch: Partial<PublishSettings>,
	) => void;
	onApplyBulkPublishSettings: (
		itemIds: string[],
		patch: Partial<PublishSettings>,
	) => void;
	onStartItemAutomation: (itemId: string) => void;
	onStartBulkAutomation: (itemIds: string[]) => void;
	onGoToIdeaGenerator: () => void;
	/** Opens the item in Content Review. */
	onOpenItem: (itemId: string) => void;
	/** Stops the server job of one item. */
	onStopItem: (itemId: string) => void;
	/** Approves waiting scripts; with andContinue the storyboard starts right away. */
	onApproveScripts: (itemIds: string[], andContinue?: boolean) => void;
	/** Writes the script again, optionally with the user's notes. */
	onRewriteScript: (itemId: string, feedback?: string) => void;
	onOpenPreview: (req: StylePreviewRequest) => void;
}

const STATUS_LABELS: Record<ContentItemStatus, string> = {
	queued: "Idea Queued",
	script_review: "Script Review",
	storyboard_ready: "Storyboard Ready",
	voiceover_ready: "Voiceover Ready",
	rendered: "MP4 Rendered",
	scheduled: "Scheduled",
	published: "Published",
	error: "Needs Attention",
};

export function WorkflowOverview({
	items,
	runningBatch,
	defaultVoStyleId,
	elevenLabsVoices,
	onDefaultVoStyleChange,
	onToggleApprove,
	onRemoveItem,
	onChangeItemStyle,
	onChangeItemVoStyle,
	onApplyBulkStyles,
	onUpdatePublishSettings,
	onApplyBulkPublishSettings,
	onStartItemAutomation,
	onStartBulkAutomation,
	onGoToIdeaGenerator,
	onOpenItem,
	onStopItem,
	onApproveScripts,
	onRewriteScript,
	onOpenPreview,
}: WorkflowOverviewProps) {
	useVideoTemplates();
	const [rewriteNotes, setRewriteNotes] = useState<Record<string, string>>({});
	const awaitingIds = useMemo(
		() =>
			items
				.filter((i) => i.status === "script_review" && !i.scriptApproved && !i.activeStep)
				.map((i) => i.id),
		[items],
	);
	const [statusFilter, setStatusFilter] = useState<"all" | ContentItemStatus>(
		"all",
	);
	const [searchQuery, setSearchQuery] = useState("");
	const [selectedRowIds, setSelectedRowIds] = useState<Set<string>>(new Set());
	const [bulkStyleId, setBulkStyleId] = useState<string>("");
	const [bulkVoStyleId, setBulkVoStyleId] = useState<string>("");
	const [bulkElevenVoiceId, setBulkElevenVoiceId] = useState<string>("");
	const [bulkElevenVoiceName, setBulkElevenVoiceName] = useState<string>("");
	const [scheduleTarget, setScheduleTarget] = useState<{
		ids: string[];
		initial: string;
		title: string;
	} | null>(null);

	// Prune selected IDs when items are removed
	useEffect(() => {
		const validIds = new Set(items.map((i) => i.id));
		setSelectedRowIds((prev) => {
			let changed = false;
			const next = new Set<string>();
			prev.forEach((id) => {
				if (validIds.has(id)) next.add(id);
				else changed = true;
			});
			return changed ? next : prev;
		});
	}, [items]);

	const counts = useMemo(() => {
		return {
			total: items.length,
			queued: items.filter((i) => i.status === "queued").length,
			script: items.filter((i) => i.status === "script_review").length,
			storyboard: items.filter((i) => i.status === "storyboard_ready").length,
			voiceover: items.filter((i) => i.status === "voiceover_ready").length,
			rendered: items.filter((i) => i.status === "rendered").length,
			scheduled: items.filter((i) => i.status === "scheduled").length,
			published: items.filter((i) => i.status === "published").length,
		};
	}, [items]);

	const filteredItems = useMemo(() => {
		const q = searchQuery.trim().toLowerCase();
		return items.filter((item) => {
			if (statusFilter !== "all" && item.status !== statusFilter) return false;
			if (!q) return true;
			return (
				item.title.toLowerCase().includes(q) ||
				item.hookLine.toLowerCase().includes(q) ||
				item.platform.toLowerCase().includes(q)
			);
		});
	}, [items, statusFilter, searchQuery]);

	const allFilteredSelected =
		filteredItems.length > 0 &&
		filteredItems.every((i) => selectedRowIds.has(i.id));

	const toggleSelectRow = (id: string) => {
		setSelectedRowIds((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
	};

	const toggleSelectAllFiltered = () => {
		setSelectedRowIds((prev) => {
			const next = new Set(prev);
			if (allFilteredSelected) {
				filteredItems.forEach((i) => next.delete(i.id));
			} else {
				filteredItems.forEach((i) => next.add(i.id));
			}
			return next;
		});
	};

	const selectByStatus = (targetStatus: ContentItemStatus) => {
		const ids = items.filter((i) => i.status === targetStatus).map((i) => i.id);
		setSelectedRowIds(new Set(ids));
	};

	const selectedIdsList = useMemo(
		() => items.filter((i) => selectedRowIds.has(i.id)).map((i) => i.id),
		[items, selectedRowIds],
	);

	const isBusy = Boolean(runningBatch);

	return (
		<section
			aria-label="Mass Content Workflow Overview"
			className="flex-1 min-w-0 bg-canvas overflow-y-auto"
		>
			<div className="max-w-[1380px] mx-auto p-6 space-y-6">
				{/* Header */}
				<div className="border-b border-line pb-5">
					<div className="flex flex-wrap items-end justify-between gap-4">
						<div>
							<h1 className="font-display text-2xl font-bold tracking-tight text-ink">
								Mass Content Workflow Overview
							</h1>
							<p className="text-sm text-ink-muted mt-1 max-w-2xl">
								Assign AI video style and VO style templates per row or in bulk,
								then start end-to-end automation on any list item or selection.
							</p>
						</div>
						<button
							type="button"
							onClick={onGoToIdeaGenerator}
							className="inline-flex min-h-11 items-center gap-2 px-4 rounded-lg bg-accent-strong hover:bg-accent-deep text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
						>
							<Plus className="w-4 h-4" aria-hidden="true" />
							Generate More Ideas
						</button>
					</div>
				</div>

				<div
					role="group"
					aria-label="Filter the queue by pipeline stage"
					className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3"
				>
					{(
						[
							{ id: "all", label: "Total Queue", count: counts.total },
							{ id: "queued", label: "1 · Ideas", count: counts.queued },
							{
								id: "script_review",
								label: "2 · Script",
								count: counts.script,
							},
							{
								id: "storyboard_ready",
								label: "3 · Storyboard",
								count: counts.storyboard,
							},
							{
								id: "voiceover_ready",
								label: "4 · Voiceover",
								count: counts.voiceover,
							},
							{
								id: "rendered",
								label: "5 · MP4 Ready",
								count: counts.rendered,
							},
							{
								id: "scheduled",
								label: "6 · Scheduled",
								count: counts.scheduled,
							},
							{
								id: "published",
								label: "7 · Published",
								count: counts.published,
							},
						] as const
					).map((stat) => {
						const active = statusFilter === stat.id;
						return (
							<button
								key={stat.id}
								type="button"
								aria-pressed={active}
								onClick={() => setStatusFilter(stat.id)}
								className={`min-h-11 p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
									active
										? "border-accent bg-raised"
										: "border-line bg-surface hover:border-line-strong"
								}`}
							>
								<p className="text-xs font-medium text-ink-muted truncate">
									{stat.label}
								</p>
								<p className="font-display text-2xl font-bold tabular-nums mt-1 text-ink">
									{stat.count}
								</p>
							</button>
						);
					})}
				</div>

				{awaitingIds.length > 0 && (
					<div
						role="status"
						className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-100"
					>
						<AlertCircle className="size-4 shrink-0 text-amber-300" aria-hidden="true" />
						<span className="flex-1 min-w-[220px]">
							{awaitingIds.length} naskah menunggu persetujuanmu. Buka{" "}
							<b>Baca naskah</b> di tiap baris untuk membaca, menyetujui, atau
							menulis ulang.
						</span>
						<button
							type="button"
							disabled={isBusy}
							onClick={() => onApproveScripts(awaitingIds)}
							className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-amber-300/60 bg-raised px-3 text-xs font-semibold text-ink hover:border-amber-200 disabled:opacity-40 cursor-pointer"
						>
							<Check className="size-3.5" aria-hidden="true" />
							Setujui semua ({awaitingIds.length})
						</button>
						<button
							type="button"
							disabled={isBusy}
							onClick={() => onApproveScripts(awaitingIds, true)}
							className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-accent-strong px-3 text-xs font-semibold text-white hover:bg-accent-deep disabled:opacity-40 cursor-pointer"
						>
							<Clapperboard className="size-3.5" aria-hidden="true" />
							Setujui semua &amp; buat storyboard
						</button>
					</div>
				)}

				{/* High-Density Content Production Queue + Bulk Style & Automation Bar */}
				<div className="rounded-xl border border-line bg-surface overflow-hidden">
					<div className="px-4 py-3 border-b border-line flex flex-wrap items-center justify-between gap-3">
						<div className="flex flex-wrap items-center gap-3">
							<h2 className="font-display text-sm font-semibold text-ink">
								Production Queue ({filteredItems.length})
							</h2>
							<div className="flex items-center gap-1.5 text-[11px] text-ink-muted">
								<button
									type="button"
									onClick={() =>
										setSelectedRowIds(new Set(filteredItems.map((i) => i.id)))
									}
									className="px-2 py-1 rounded border border-line bg-raised hover:text-ink cursor-pointer"
								>
									Select All
								</button>
								<button
									type="button"
									onClick={() => selectByStatus("queued")}
									className="px-2 py-1 rounded border border-line bg-raised hover:text-ink cursor-pointer"
								>
									Select Queued
								</button>
								{selectedRowIds.size > 0 && (
									<button
										type="button"
										onClick={() => setSelectedRowIds(new Set())}
										className="px-2 py-1 rounded text-ink-muted hover:text-ink cursor-pointer"
									>
										Clear ({selectedRowIds.size})
									</button>
								)}
							</div>
						</div>

						<input
							type="text"
							value={searchQuery}
							onChange={(e) => setSearchQuery(e.target.value)}
							placeholder="Search title, hook, or platform..."
							className="w-full sm:w-64 rounded-lg border border-line bg-raised px-3 py-1.5 text-xs text-ink placeholder-ink-faint focus:border-accent focus:outline-none"
						/>
					</div>

					{/* Bulk Style Assignment & Bulk Publish/Automation Strip */}
					<div className="px-4 py-2.5 border-b border-line bg-raised space-y-2">
						<div className="flex flex-wrap items-center justify-between gap-3">
							<div className="flex flex-wrap items-center gap-2.5">
								<span className="text-xs font-medium text-ink-soft tabular-nums whitespace-nowrap">
									{selectedIdsList.length} selected
								</span>

								<button
									type="button"
									disabled={isBusy}
									onClick={() =>
										onOpenPreview({
											tab: "video",
											styleId: bulkStyleId || allVideoTemplates()[0].id,
											voStyleId: bulkVoStyleId || defaultVoStyleId,
											targetTitle: `Bulk Picker (${selectedIdsList.length} selected)`,
											applyButtonLabel: "Choose for Bulk Apply",
											onApplyStyle: (id) => setBulkStyleId(id),
											onApplyVoStyle: (id, voiceId, voiceName) => {
												setBulkVoStyleId(id);
												setBulkElevenVoiceId(voiceId || "");
												setBulkElevenVoiceName(voiceName || "");
											},
										})
									}
									className="inline-flex items-center justify-between gap-2 rounded-md border border-line bg-raised hover:border-accent disabled:opacity-50 px-2.5 py-1.5 text-xs text-ink cursor-pointer"
								>
									<span className="truncate max-w-[170px]">
										{bulkStyleId
											? allVideoTemplates().find((s) => s.id === bulkStyleId)
													?.name
											: "Bulk AI Video Style..."}
									</span>
									<ChevronDown className="w-3.5 h-3.5 text-ink-muted shrink-0" />
								</button>

								<button
									type="button"
									disabled={isBusy}
									onClick={() =>
										onOpenPreview({
											tab: "vo",
											styleId: bulkStyleId || allVideoTemplates()[0].id,
											voStyleId: bulkVoStyleId || defaultVoStyleId,
											elevenLabsVoiceId: bulkElevenVoiceId || undefined,
											targetTitle: `Bulk Picker (${selectedIdsList.length} selected)`,
											applyButtonLabel: "Choose for Bulk Apply",
											onApplyStyle: (id) => setBulkStyleId(id),
											onApplyVoStyle: (id, voiceId, voiceName) => {
												setBulkVoStyleId(id);
												setBulkElevenVoiceId(voiceId || "");
												setBulkElevenVoiceName(voiceName || "");
											},
										})
									}
									className="inline-flex items-center justify-between gap-2 rounded-md border border-line bg-raised hover:border-line-strong disabled:opacity-50 px-2.5 py-1.5 text-xs text-ink cursor-pointer"
								>
									<span className="truncate max-w-[200px]">
										{bulkVoStyleId
											? `${VO_STYLE_TEMPLATES.find((v) => v.id === bulkVoStyleId)?.name}${bulkElevenVoiceName ? ` (${bulkElevenVoiceName})` : ""}`
											: "Bulk ElevenLabs VO Style..."}
									</span>
									<ChevronDown className="w-3.5 h-3.5 text-ink-muted shrink-0" />
								</button>

								<button
									type="button"
									disabled={
										isBusy ||
										selectedIdsList.length === 0 ||
										(!bulkStyleId && !bulkVoStyleId)
									}
									onClick={() => {
										onApplyBulkStyles(
											selectedIdsList,
											bulkStyleId || null,
											bulkVoStyleId || null,
											bulkElevenVoiceId || undefined,
											bulkElevenVoiceName || undefined,
										);
									}}
									className="px-3 py-1.5 rounded-md border border-line bg-raised hover:border-line-strong disabled:opacity-40 text-xs font-semibold text-ink transition-colors whitespace-nowrap shrink-0 cursor-pointer"
								>
									Apply Styles ({selectedIdsList.length})
								</button>
							</div>

							<button
								type="button"
								disabled={isBusy || selectedIdsList.length === 0}
								onClick={() => onStartBulkAutomation(selectedIdsList)}
								className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md border border-line bg-raised hover:border-line-strong disabled:opacity-40 text-xs font-semibold text-ink transition-colors whitespace-nowrap shrink-0 cursor-pointer"
							>
								{runningBatch === "automation" ? (
									<Loader2 className="w-3.5 h-3.5 animate-spin" />
								) : (
									<Play className="w-3.5 h-3.5 fill-current" />
								)}
								Start Automation on Selected ({selectedIdsList.length})
							</button>
							{selectedIdsList.some((id) => awaitingIds.includes(id)) && (
								<button
									type="button"
									disabled={isBusy}
									onClick={() =>
										onApproveScripts(selectedIdsList.filter((id) => awaitingIds.includes(id)))
									}
									className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md border border-emerald-500/50 bg-emerald-500/10 hover:bg-emerald-500/20 disabled:opacity-40 text-xs font-semibold text-emerald-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
								>
									<Check className="w-3.5 h-3.5" />
									Setujui naskah terpilih (
									{selectedIdsList.filter((id) => awaitingIds.includes(id)).length})
								</button>
							)}
						</div>

						{selectedIdsList.length > 0 && (
							<div className="flex flex-wrap items-center gap-2 pt-2 border-t border-line/80 text-[11px]">
								<span className="text-ink-muted font-medium">
									Bulk Publish Options:
								</span>
								<button
									type="button"
									onClick={() =>
										onApplyBulkPublishSettings(selectedIdsList, {
											aiLabelEnabled: true,
										})
									}
									className="px-2 py-1 rounded border border-line bg-raised hover:border-accent text-ink-soft cursor-pointer"
								>
									AI Label On
								</button>
								<button
									type="button"
									onClick={() =>
										onApplyBulkPublishSettings(selectedIdsList, {
											aiLabelEnabled: false,
										})
									}
									className="px-2 py-1 rounded border border-line bg-raised hover:border-ink-faint text-ink-muted cursor-pointer"
								>
									AI Label Off
								</button>
								<button
									type="button"
									onClick={() =>
										onApplyBulkPublishSettings(selectedIdsList, {
											youtubeNotForKids: true,
										})
									}
									className="px-2 py-1 rounded border border-line bg-raised hover:border-line-strong text-ink-soft cursor-pointer"
								>
									YT: Not for Kids
								</button>
								<button
									type="button"
									onClick={() =>
										onApplyBulkPublishSettings(selectedIdsList, {
											publishMode: "now",
										})
									}
									className="px-2 py-1 rounded border border-line bg-raised hover:border-accent text-ink-soft cursor-pointer"
								>
									Publish Now
								</button>
								<button
									type="button"
									onClick={() =>
										setScheduleTarget({
											ids: selectedIdsList,
											initial:
												items.find((i) => i.id === selectedIdsList[0])
													?.publishSettings.scheduledAt ?? "",
											title: `Schedule ${selectedIdsList.length} selected`,
										})
									}
									className="px-2 py-1 rounded border border-line bg-raised hover:border-line-strong text-ink-soft cursor-pointer"
								>
									Set Scheduled...
								</button>
							</div>
						)}
					</div>

					{filteredItems.length === 0 ? (
						<div className="p-10 text-center space-y-3">
							<p className="text-sm font-medium text-ink-soft">
								{items.length === 0
									? "The production queue is empty"
									: "No videos match the current filter or search"}
							</p>
							<p className="text-xs text-ink-muted">
								{items.length === 0
									? "Generate a batch of ideas and add the ones you want to produce."
									: "Clear the search box or pick another stage above."}
							</p>
							{items.length === 0 ? (
								<button
									type="button"
									onClick={onGoToIdeaGenerator}
									className="inline-flex min-h-11 items-center rounded-lg border border-line bg-raised px-4 text-xs font-semibold text-ink hover:border-line-strong cursor-pointer"
								>
									Open Idea Generator
								</button>
							) : (
								<button
									type="button"
									onClick={() => {
										setStatusFilter("all");
										setSearchQuery("");
									}}
									className="inline-flex min-h-11 items-center rounded-lg border border-line bg-raised px-4 text-xs font-semibold text-ink hover:border-line-strong cursor-pointer"
								>
									Clear filter and search
								</button>
							)}
						</div>
					) : (
						<div className="overflow-x-auto">
							<table className="w-full text-left border-collapse">
								<thead>
									<tr className="border-b border-line text-[11px] font-medium text-ink-muted">
										<th className="py-2.5 pl-4 pr-2 w-9">
											<input
												type="checkbox"
												aria-label="Select all visible rows"
												checked={allFilteredSelected}
												onChange={toggleSelectAllFiltered}
												className="rounded border-line-strong bg-raised accent-accent cursor-pointer"
											/>
										</th>
										<th className="py-2.5 px-2 w-10">#</th>
										<th className="py-2.5 px-3">Content &amp; Hook</th>
										<th className="py-2.5 px-3">AI Video Style</th>
										<th className="py-2.5 px-3">VO Style (ElevenLabs)</th>
										<th className="py-2.5 px-3">List Publish Options</th>
										<th className="py-2.5 px-3">Pipeline Stage</th>
										<th className="py-2.5 px-3 text-right">Duration / MP4</th>
										<th className="py-2.5 px-2 text-center">OK</th>
										<th className="py-2.5 px-4 text-right">
											Automation &amp; Actions
										</th>
									</tr>
								</thead>
								<tbody className="divide-y divide-line text-xs">
									{filteredItems.map((item, idx) => {
										const isChecked = selectedRowIds.has(item.id);
										const isRowAutomating = Boolean(item.activeStep);
										const durationSec =
											item.scenes.length > 0
												? getSceneTimelineLayout(item.scenes).totalDurationSec
												: item.targetDurationSec;
										const isFinished =
											item.status === "rendered" || item.status === "published";

										return (
											<tr
												key={item.id}
												onClick={(e) => {
													// Controls inside the row keep their own behaviour.
													if (
														(e.target as HTMLElement).closest(
															"button,a,input,select,textarea,label,summary,details",
														)
													)
														return;
													onOpenItem(item.id);
												}}
												title="Buka di Content Review"
												className={`cursor-pointer transition-colors ${
													isChecked ? "bg-hover" : "hover:bg-raised"
												}`}
											>
												<td className="py-2.5 pl-4 pr-2 align-top">
													<input
														type="checkbox"
														aria-label={`Select ${item.title}`}
														checked={isChecked}
														onChange={() => toggleSelectRow(item.id)}
														className="rounded border-line-strong bg-raised accent-accent cursor-pointer mt-1"
													/>
												</td>

												<td className="py-2.5 px-2 font-mono tabular-nums text-ink-faint align-top">
													{String(idx + 1).padStart(2, "0")}
												</td>

												<td className="py-2.5 px-3 max-w-[210px] align-top">
													<button
														type="button"
														onClick={() => onOpenItem(item.id)}
														aria-label={`Buka ${item.title} di Content Review`}
														className="block max-w-full cursor-pointer truncate text-left font-semibold text-ink hover:text-accent hover:underline"
													>
														{item.title}
													</button>
													<p className="text-[11px] text-ink-muted truncate mt-0.5">
														“{item.hookLine}”
													</p>
													{item.errorMessage && (
														<p className="text-[11px] text-danger-ink line-clamp-2 mt-0.5">
															{item.errorMessage}
														</p>
													)}
													{!item.errorMessage && item.automationNote && (
														<p className="mt-0.5 max-w-[260px] text-[11px] text-amber-300 line-clamp-2">
															{item.automationNote}
														</p>
													)}
													{item.autoRun && item.activeStep && (
														<p className="mt-0.5 text-[11px] text-ink-faint">Berjalan otomatis</p>
													)}
													{item.script && (() => {
														const awaiting = awaitingIds.includes(item.id);
														return (
															<details className="mt-1 text-[11px]" open={awaiting && filteredItems.length <= 3}>
																<summary
																	className={`cursor-pointer hover:underline ${awaiting ? "font-semibold text-amber-300" : "text-accent"}`}
																>
																	{awaiting ? "Baca naskah (perlu disetujui)" : "Lihat naskah"}
																</summary>
																<div className="mt-1.5 w-[320px] space-y-1.5 whitespace-normal rounded-md border border-line bg-canvas p-2.5 text-ink-soft">
																	<p>
																		<b className="text-ink">Hook:</b> {item.script.hook}
																	</p>
																	<p className="whitespace-pre-line">{item.script.body}</p>
																	<p>
																		<b className="text-ink">CTA:</b> {item.script.cta}
																	</p>
																	{awaiting && (
																		<div className="space-y-2 border-t border-line pt-2">
																			<div className="flex flex-wrap gap-1.5">
																				<button
																					type="button"
																					disabled={isBusy}
																					onClick={() => onApproveScripts([item.id])}
																					className="inline-flex min-h-8 items-center gap-1 rounded-md bg-emerald-600 px-2.5 font-semibold text-white hover:bg-emerald-500 disabled:opacity-40 cursor-pointer"
																				>
																					<Check className="size-3.5" aria-hidden="true" />
																					Setujui naskah
																				</button>
																				<button
																					type="button"
																					disabled={isBusy}
																					onClick={() => onApproveScripts([item.id], true)}
																					className="inline-flex min-h-8 items-center gap-1 rounded-md border border-line bg-raised px-2.5 font-medium text-ink hover:border-line-strong disabled:opacity-40 cursor-pointer"
																				>
																					Setujui &amp; buat storyboard
																				</button>
																			</div>
																			<label className="block">
																				<span className="text-ink-muted">Catatan untuk tulis ulang (opsional)</span>
																				<textarea
																					rows={2}
																					value={rewriteNotes[item.id] ?? ""}
																					onChange={(e) =>
																						setRewriteNotes((n) => ({ ...n, [item.id]: e.target.value }))
																					}
																					placeholder="Contoh: hook lebih tajam, pakai bahasa santai"
																					className="mt-1 w-full rounded-md border border-line bg-raised px-2 py-1 text-ink placeholder-ink-faint focus:border-accent focus:outline-none"
																				/>
																			</label>
																			<button
																				type="button"
																				disabled={isBusy}
																				onClick={() => {
																					onRewriteScript(item.id, rewriteNotes[item.id]);
																					setRewriteNotes((n) => ({ ...n, [item.id]: "" }));
																				}}
																				className="inline-flex min-h-8 items-center gap-1 rounded-md border border-line bg-raised px-2.5 font-medium text-ink-soft hover:text-ink disabled:opacity-40 cursor-pointer"
																			>
																				<RotateCw className="size-3.5" aria-hidden="true" />
																				Tulis ulang
																			</button>
																		</div>
																	)}
																</div>
															</details>
														);
													})()}
												</td>

												<td className="py-2.5 px-3 align-top">
													{(() => {
														const tpl =
															allVideoTemplates().find(
																(s) => s.id === item.styleId,
															) ?? allVideoTemplates()[0];
														return (
															<div className="space-y-1 w-36">
																<button
																	type="button"
																	disabled={isBusy}
																	aria-label={`Select & Preview AI Video Style for ${item.title}`}
																	onClick={() =>
																		onOpenPreview({
																			tab: "video",
																			styleId: item.styleId,
																			voStyleId: item.voStyleId,
																			elevenLabsVoiceId: item.elevenLabsVoiceId,
																			sampleHookText: item.hookLine,
																			targetTitle: item.title,
																			applyButtonLabel: "Apply AI Video Style",
																			onApplyStyle: (styleId) =>
																				onChangeItemStyle(item.id, styleId),
																			onApplyVoStyle: (
																				voStyleId,
																				voiceId,
																				voiceName,
																			) =>
																				onChangeItemVoStyle(
																					item.id,
																					voStyleId,
																					voiceId,
																					voiceName,
																				),
																		})
																	}
																	className="w-full inline-flex items-center justify-between gap-1.5 rounded-md border border-line bg-raised hover:border-accent disabled:opacity-50 px-2.5 py-1.5 text-[11px] font-medium text-ink transition-colors cursor-pointer"
																>
																	<span className="truncate">{tpl.name}</span>
																	<ChevronDown className="w-3 h-3 text-ink-muted shrink-0" />
																</button>
																<p className="text-[11px] font-mono text-ink-muted truncate">
																	{tpl.pacingLabel} · {tpl.defaultTransition}
																</p>
															</div>
														);
													})()}
												</td>

												<td className="py-2.5 px-3 align-top">
													{(() => {
														const vo =
															VO_STYLE_TEMPLATES.find(
																(v) => v.id === item.voStyleId,
															) ?? VO_STYLE_TEMPLATES[0];
														const resolvedVoice = elevenLabsVoices.find(
															(v) => v.voiceId === item.elevenLabsVoiceId,
														);
														const voiceLabel =
															resolvedVoice?.name || item.voiceName || "suara otomatis";
														return (
															<div className="space-y-1 w-40">
																<button
																	type="button"
																	disabled={isBusy}
																	aria-label={`Select & Preview ElevenLabs VO Style for ${item.title}`}
																	onClick={() =>
																		onOpenPreview({
																			tab: "vo",
																			styleId: item.styleId,
																			voStyleId: item.voStyleId,
																			elevenLabsVoiceId: item.elevenLabsVoiceId,
																			sampleHookText:
																				item.voiceoverScript || item.hookLine,
																			targetTitle: item.title,
																			applyButtonLabel:
																				"Apply ElevenLabs VO Style",
																			onApplyStyle: (styleId) =>
																				onChangeItemStyle(item.id, styleId),
																			onApplyVoStyle: (
																				voStyleId,
																				voiceId,
																				voiceName,
																			) =>
																				onChangeItemVoStyle(
																					item.id,
																					voStyleId,
																					voiceId,
																					voiceName,
																				),
																		})
																	}
																	className="w-full inline-flex items-center justify-between gap-1.5 rounded-md border border-line bg-raised hover:border-line-strong disabled:opacity-50 px-2.5 py-1.5 text-[11px] font-medium text-ink transition-colors cursor-pointer"
																>
																	<span className="truncate">{vo.name}</span>
																	<ChevronDown className="w-3 h-3 text-ink-muted shrink-0" />
																</button>
																<p className="text-[11px] font-mono text-ink-muted truncate">
																	ElevenLabs · {voiceLabel} · {vo.toneLabel}
																</p>
															</div>
														);
													})()}
												</td>

												{/* Per-List Publish Options (Channels, AI Label, YT Not for Kids, Publish Now / Scheduled) */}
												<td className="py-2.5 px-3 align-top">
													<div className="space-y-1.5 min-w-[200px]">
														<div className="flex flex-wrap items-center gap-1">
															{(
																[
																	{ key: "tiktok", label: "TT" },
																	{ key: "instagram", label: "IG" },
																	{ key: "youtube", label: "YT" },
																] as const
															).map((ch) => {
																const on =
																	item.publishSettings.channels[ch.key];
																return (
																	<button
																		key={ch.key}
																		type="button"
																		onClick={() =>
																			onUpdatePublishSettings(item.id, {
																				channels: {
																					...item.publishSettings.channels,
																					[ch.key]: !on,
																				},
																			})
																		}
																		className={`px-1.5 py-0.5 rounded border text-[11px] font-mono cursor-pointer ${
																			on
																				? "border-accent bg-accent/15 text-ink"
																				: "border-line bg-raised text-ink-faint"
																		}`}
																		title={`Toggle ${ch.key}`}
																	>
																		{ch.label}
																	</button>
																);
															})}

															<button
																type="button"
																onClick={() =>
																	onUpdatePublishSettings(item.id, {
																		aiLabelEnabled:
																			!item.publishSettings.aiLabelEnabled,
																	})
																}
																className={`px-1.5 py-0.5 rounded border text-[11px] font-mono cursor-pointer ${
																	item.publishSettings.aiLabelEnabled
																		? "border-accent bg-accent/15 text-ink"
																		: "border-line bg-raised text-ink-faint"
																}`}
																title="Toggle AI-Generated Content Label"
															>
																{item.publishSettings.aiLabelEnabled
																	? "AI Label"
																	: "No AI Label"}
															</button>

															<button
																type="button"
																onClick={() =>
																	onUpdatePublishSettings(item.id, {
																		youtubeNotForKids:
																			!item.publishSettings.youtubeNotForKids,
																	})
																}
																className={`px-1.5 py-0.5 rounded border text-[11px] font-mono cursor-pointer ${
																	item.publishSettings.youtubeNotForKids
																		? "border-line bg-raised text-ink-soft"
																		: "border-amber-400/70 bg-amber-500/10 text-amber-300"
																}`}
																title="Toggle YouTube Not Made for Kids"
															>
																{item.publishSettings.youtubeNotForKids
																	? "YT: Not Kids"
																	: "YT: Kids"}
															</button>
														</div>

														<div className="flex items-center gap-1.5">
															<button
																type="button"
																onClick={() =>
																	item.publishSettings.publishMode === "now"
																		? setScheduleTarget({
																				ids: [item.id],
																				initial:
																					item.publishSettings.scheduledAt,
																				title: "Schedule post",
																			})
																		: onUpdatePublishSettings(item.id, {
																				publishMode: "now",
																			})
																}
																className={`px-2 py-0.5 rounded border text-[11px] font-mono cursor-pointer shrink-0 ${
																	item.publishSettings.publishMode ===
																	"schedule"
																		? "border-accent bg-accent/15 text-ink"
																		: "border-line bg-raised text-ink-soft"
																}`}
															>
																{item.publishSettings.publishMode === "schedule"
																	? "Scheduled"
																	: "Publish Now"}
															</button>

															{item.publishSettings.publishMode ===
																"schedule" && (
																<button
																	type="button"
																	aria-label={`Change schedule for ${item.title}: ${formatSchedule(item.publishSettings.scheduledAt)}`}
																	onClick={() =>
																		setScheduleTarget({
																			ids: [item.id],
																			initial: item.publishSettings.scheduledAt,
																			title: "Schedule post",
																		})
																	}
																	className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded border border-accent bg-accent/15 px-2 font-mono text-[11px] tabular-nums text-ink hover:bg-accent/25"
																>
																	<CalendarDays
																		className="size-3.5"
																		aria-hidden="true"
																	/>
																	{formatSchedule(
																		item.publishSettings.scheduledAt,
																	)}
																</button>
															)}
														</div>
													</div>
												</td>

												<td className="py-2.5 px-3 whitespace-nowrap align-top">
													{isRowAutomating ? (
														<span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-accent/40 bg-accent/10 font-medium text-accent">
															<Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
															<span className="truncate max-w-[150px]">
																{item.activeStep || "Memproses"}
															</span>
														</span>
													) : (
														<span
															className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border font-medium ${
																item.status === "published"
																	? "border-accent/40 bg-accent/10 text-accent"
																	: item.status === "scheduled"
																		? "border-violet-500/40 bg-violet-500/10 text-violet-300"
																		: item.status === "rendered"
																			? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
																			: item.status === "voiceover_ready"
																				? "border-amber-400/40 bg-amber-500/10 text-amber-300"
																				: item.status === "storyboard_ready"
																					? "border-info/40 bg-info/10 text-info-ink"
																					: item.status === "error"
																						? "border-danger/40 bg-danger/10 text-danger-ink"
																						: "border-line-strong/40 bg-raised text-ink-soft"
															}`}
														>
															{item.status === "published" && (
																<CheckCircle2 className="w-3.5 h-3.5" />
															)}
															{item.status === "scheduled" && (
																<Clock className="w-3.5 h-3.5" />
															)}
															{item.status === "rendered" && (
																<CheckCircle2 className="w-3.5 h-3.5" />
															)}
															{item.status === "voiceover_ready" && (
																<Mic className="w-3.5 h-3.5" />
															)}
															{item.status === "storyboard_ready" && (
																<Clapperboard className="w-3.5 h-3.5" />
															)}
															{item.status === "error" && (
																<AlertCircle className="w-3.5 h-3.5" />
															)}
															<span>{STATUS_LABELS[item.status]}</span>
														</span>
													)}
												</td>

												<td className="py-2.5 px-3 text-right font-mono tabular-nums text-ink-muted whitespace-nowrap align-top">
													{durationSec.toFixed(1)}s
													{item.renderedMp4 && item.renderedMp4.sizeBytes > 0
														? ` ·${(item.renderedMp4.sizeBytes / (1024 * 1024)).toFixed(1)}MB`
														: ""}
												</td>

												<td className="py-2.5 px-2 text-center align-top">
													<button
														type="button"
														onClick={() => onToggleApprove(item.id)}
														aria-pressed={item.approved}
														aria-label={
															item.status === "script_review" && !item.scriptApproved
																? `Setujui naskah ${item.title}`
																: item.approved
																	? "Unapprove item"
																	: "Approve item"
														}
														title={
															item.status === "script_review" && !item.scriptApproved
																? "Setujui naskah"
																: undefined
														}
														className={`w-6 h-6 rounded border inline-flex items-center justify-center transition-colors cursor-pointer ${
															item.approved
																? "border-emerald-500 bg-emerald-500/20 text-emerald-400"
																: "border-line-strong bg-raised text-transparent hover:border-ink-faint"
														}`}
													>
														<Check className="w-3.5 h-3.5" />
													</button>
												</td>

												<td className="py-2.5 px-4 text-right whitespace-nowrap align-top">
													<div className="inline-flex items-center gap-1.5">
														{isRowAutomating ? (
															<button
																type="button"
																onClick={() => onStopItem(item.id)}
																className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-danger hover:brightness-110 text-[11px] font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
															>
																<Square className="w-3 h-3 fill-current" />
																Stop
															</button>
														) : (
															<button
																type="button"
																disabled={isBusy}
																onClick={() =>
																	awaitingIds.includes(item.id)
																		? onApproveScripts([item.id], true)
																		: onStartItemAutomation(item.id)
																}
																className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${
																	isFinished
																		? "border border-line bg-raised hover:border-accent text-ink-soft"
																		: "border border-line bg-raised hover:border-line-strong text-ink"
																}`}
															>
																{awaitingIds.includes(item.id) ? (
																	<>
																		<Check className="w-3 h-3" />
																		Setujui &amp; lanjut
																	</>
																) : isFinished ? (
																	<>
																		<RotateCw className="w-3 h-3" />
																		Re-Run
																	</>
																) : (
																	<>
																		<Play className="w-3 h-3 fill-current" />
																		Start Automation
																	</>
																)}
															</button>
														)}

														<button
															type="button"
															disabled={isRowAutomating}
															onClick={() => onRemoveItem(item.id)}
															aria-label={`Remove ${item.title}`}
															className="p-1.5 rounded-md border border-line bg-raised hover:border-danger disabled:opacity-40 text-ink-muted hover:text-danger-ink transition-colors cursor-pointer"
														>
															<Trash2 className="w-3.5 h-3.5" />
														</button>
													</div>
												</td>
											</tr>
										);
									})}
								</tbody>
							</table>
						</div>
					)}
				</div>
			</div>
			{scheduleTarget && (
				<ScheduleDialog
					title={scheduleTarget.title}
					initial={scheduleTarget.initial}
					onClose={() => setScheduleTarget(null)}
					onApply={(iso) => {
						onApplyBulkPublishSettings(scheduleTarget.ids, {
							publishMode: "schedule",
							scheduledAt: iso,
						});
						setScheduleTarget(null);
					}}
				/>
			)}
		</section>
	);
}

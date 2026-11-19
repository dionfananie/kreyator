import { useMemo, useState } from "react";
import {
	AlertCircle,
	Lightbulb,
	Loader2,
	Play,
	Plus,
	Search,
} from "lucide-react";
import {
	CONTEXT_INSTRUCTION_PRESETS,
	VIDEO_STYLE_TEMPLATES,
	VO_STYLE_TEMPLATES,
} from "../presets";
import { VoiceSampleButton, VoiceSampleError } from "./VoiceSampleButton";
import type {
	ContentGoal,
	GeneratedIdea,
	PlatformTarget,
	StylePreviewRequest,
} from "../types";

interface IdeaBatchGeneratorProps {
	topic: string;
	platform: PlatformTarget;
	goal: ContentGoal;
	contextInstruction: string;
	selectedStyleId: string;
	selectedVoStyleId: string;
	ideaBatchCount: number;
	ideas: GeneratedIdea[];
	isGeneratingIdeas: boolean;
	ideasError: string | null;
	onTopicChange: (val: string) => void;
	onPlatformChange: (val: PlatformTarget) => void;
	onGoalChange: (val: ContentGoal) => void;
	onContextInstructionChange: (val: string) => void;
	onStyleSelect: (styleId: string) => void;
	onVoStyleSelect: (voStyleId: string) => void;
	onIdeaBatchCountChange: (count: number) => void;
	onGenerateIdeas: () => void;
	onQueueSelectedIdeas: (selected: GeneratedIdea[]) => void;
	onOpenPreview: (req: StylePreviewRequest) => void;
}

export function IdeaBatchGenerator({
	topic,
	platform,
	goal,
	contextInstruction,
	selectedStyleId,
	selectedVoStyleId,
	ideaBatchCount,
	ideas,
	isGeneratingIdeas,
	ideasError,
	onTopicChange,
	onPlatformChange,
	onGoalChange,
	onContextInstructionChange,
	onStyleSelect,
	onVoStyleSelect,
	onIdeaBatchCountChange,
	onGenerateIdeas,
	onQueueSelectedIdeas,
	onOpenPreview,
}: IdeaBatchGeneratorProps) {
	const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
	const [search, setSearch] = useState("");

	const filteredIdeas = useMemo(() => {
		const q = search.trim().toLowerCase();
		if (!q) return ideas;
		return ideas.filter(
			(idea) =>
				idea.title.toLowerCase().includes(q) ||
				idea.hookLine.toLowerCase().includes(q) ||
				idea.angleRationale.toLowerCase().includes(q),
		);
	}, [ideas, search]);

	const toggleId = (id: string) => {
		setCheckedIds((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
	};

	const selectRange = (count: number) => {
		const target = filteredIdeas.slice(0, count).map((i) => i.id);
		setCheckedIds(new Set(target));
	};

	const selectedIdeasList = useMemo(
		() => ideas.filter((i) => checkedIds.has(i.id)),
		[ideas, checkedIds],
	);

	return (
		<section
			aria-label="Mass Idea Generator"
			className="flex-1 min-w-0 bg-canvas overflow-y-auto"
		>
			<div className="max-w-6xl mx-auto p-6 space-y-6">
				<div className="border-b border-line pb-5">
					<h1 className="font-display text-2xl font-bold tracking-tight text-ink">
						Batch Idea Generator
					</h1>
					<p className="text-sm text-ink-muted mt-1 max-w-2xl">
						Describe the topic, set the context rules and default styles, then
						pick the ideas worth producing and add them to the queue.
					</p>
				</div>

				{/* Prompt & Context Form */}
				<div className="p-5 rounded-xl border border-line bg-surface space-y-5">
					<div className="grid grid-cols-1 md:grid-cols-3 gap-4">
						<div className="md:col-span-2 space-y-1.5">
							<label
								htmlFor="mass-topic"
								className="flex items-center gap-2 text-xs font-medium text-ink-soft"
							>
								<span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full border border-line-strong bg-raised px-1.5 font-mono text-[11px] text-ink-soft">
									1
								</span>
								Campaign Topic, Product, or Niche
							</label>
							<input
								id="mass-topic"
								type="text"
								value={topic}
								onChange={(e) => onTopicChange(e.target.value)}
								placeholder="e.g., Specialty pour-over coffee brand or SaaS workflow automation"
								className="w-full rounded-lg border border-line bg-raised px-3.5 py-2.5 text-sm text-ink placeholder-ink-faint focus:border-accent focus:outline-none"
							/>
						</div>

						<div className="grid grid-cols-2 gap-2.5">
							<div className="space-y-1.5">
								<label
									htmlFor="mass-platform"
									className="block text-xs font-medium text-ink-soft"
								>
									Platform
								</label>
								<select
									id="mass-platform"
									value={platform}
									onChange={(e) =>
										onPlatformChange(e.target.value as PlatformTarget)
									}
									className="w-full rounded-lg border border-line bg-raised px-2.5 py-2.5 text-xs text-ink focus:border-accent focus:outline-none"
								>
									<option value="both">TikTok & Reels</option>
									<option value="tiktok">TikTok</option>
									<option value="reels">Instagram Reels</option>
								</select>
							</div>

							<div className="space-y-1.5">
								<label
									htmlFor="mass-goal"
									className="block text-xs font-medium text-ink-soft"
								>
									Goal
								</label>
								<select
									id="mass-goal"
									value={goal}
									onChange={(e) => onGoalChange(e.target.value as ContentGoal)}
									className="w-full rounded-lg border border-line bg-raised px-2.5 py-2.5 text-xs text-ink focus:border-accent focus:outline-none"
								>
									<option value="viral-reach">Viral Reach</option>
									<option value="product-drop">Product Drop</option>
									<option value="education">Educational</option>
									<option value="brand-story">Brand Story</option>
								</select>
							</div>
						</div>
					</div>

					<div className="space-y-2">
						<label
							htmlFor="mass-context"
							className="flex items-center gap-2 text-xs font-medium text-ink-soft"
						>
							<span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full border border-line-strong bg-raised px-1.5 font-mono text-[11px] text-ink-soft">
								2
							</span>
							Context Instruction (Applies to all generated ideas & storyboards)
						</label>
						<textarea
							id="mass-context"
							rows={2}
							value={contextInstruction}
							onChange={(e) => onContextInstructionChange(e.target.value)}
							className="w-full rounded-lg border border-line bg-raised px-3.5 py-2.5 text-xs leading-relaxed text-ink focus:border-accent focus:outline-none resize-none"
						/>
						<div className="flex flex-wrap gap-1.5">
							{CONTEXT_INSTRUCTION_PRESETS.map((preset) => (
								<button
									key={preset.label}
									type="button"
									onClick={() => onContextInstructionChange(preset.value)}
									className="px-2.5 py-1 rounded border border-line bg-raised hover:border-ink-faint text-[11px] text-ink-muted hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
								>
									{preset.label}
								</button>
							))}
						</div>
					</div>

					<div className="space-y-2">
						<span className="flex items-center gap-2 text-xs font-medium text-ink-soft">
							<span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full border border-line-strong bg-raised px-1.5 font-mono text-[11px] text-ink-soft">
								3
							</span>
							Default Template Video Style AI (open a template to watch it play)
						</span>
						<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
							{VIDEO_STYLE_TEMPLATES.map((tpl) => {
								const isSelected = selectedStyleId === tpl.id;
								return (
									<button
										key={tpl.id}
										type="button"
										onClick={() => {
											onStyleSelect(tpl.id);
											onOpenPreview({
												tab: "video",
												styleId: tpl.id,
												voStyleId: selectedVoStyleId,
												targetTitle: "Default Video Style",
												applyButtonLabel: "Use This AI Video Style",
												onApplyStyle: onStyleSelect,
												onApplyVoStyle: onVoStyleSelect,
											});
										}}
										className={`p-3 rounded-xl border text-left flex items-center gap-3 transition-colors cursor-pointer ${
											isSelected
												? "border-accent bg-raised"
												: "border-line bg-raised/60 hover:border-line-strong "
										}`}
									>
										<span className="relative shrink-0">
											<img
												src={tpl.previewImageUrl}
												alt=""
												width={40}
												height={64}
												loading="lazy"
												className="h-16 w-10 rounded-md bg-canvas object-cover"
											/>
											<span
												aria-hidden="true"
												className="absolute inset-0 grid place-items-center rounded-md bg-black/45"
											>
												<Play className="size-4 fill-white text-white" />
											</span>
										</span>
										<div className="min-w-0 flex-1">
											<p className="text-xs font-semibold text-ink truncate">
												{tpl.name}
											</p>
											<p className="text-[11px] font-mono text-ink-muted truncate">
												{tpl.pacingLabel}
											</p>
											<p className="text-[11px] text-ink-faint truncate">
												{tpl.defaultTransition}
											</p>
										</div>
									</button>
								);
							})}
						</div>
					</div>

					<div className="space-y-2">
						<span className="flex items-center gap-2 text-xs font-medium text-ink-soft">
							<span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full border border-line-strong bg-raised px-1.5 font-mono text-[11px] text-ink-soft">
								4
							</span>
							Default ElevenLabs Voiceover (VO) Style Template (press play to
							hear a sample)
						</span>
						<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
							{VO_STYLE_TEMPLATES.map((vo) => {
								const isSelected = selectedVoStyleId === vo.id;
								return (
									<div key={vo.id} className="relative">
										<button
											type="button"
											onClick={() => {
												onVoStyleSelect(vo.id);
												onOpenPreview({
													tab: "vo",
													styleId: selectedStyleId,
													voStyleId: vo.id,
													elevenLabsVoiceId: vo.elevenLabsVoiceId,
													targetTitle: "Default ElevenLabs VO Style",
													applyButtonLabel: "Use This ElevenLabs VO Style",
													onApplyStyle: onStyleSelect,
													onApplyVoStyle: (voId) => onVoStyleSelect(voId),
												});
											}}
											className={`w-full p-3 pr-14 rounded-xl border text-left transition-colors cursor-pointer ${
												isSelected
													? "border-accent bg-raised"
													: "border-line bg-raised/60 hover:border-line-strong "
											}`}
										>
											<p className="text-xs font-semibold text-ink truncate">
												{vo.name}
											</p>
											<p className="text-[11px] font-mono text-ink-muted truncate">
												ElevenLabs · {vo.voiceName} · {vo.toneLabel}
											</p>
										</button>
										<div className="absolute right-2 top-1.5">
											<VoiceSampleButton
												voiceId={vo.elevenLabsVoiceId}
												name={vo.elevenLabsVoiceName}
											/>
										</div>
										<VoiceSampleError voiceId={vo.elevenLabsVoiceId} />
									</div>
								);
							})}
						</div>
					</div>

					<div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-line">
						<div className="flex items-center gap-3">
							<span className="text-xs font-medium text-ink-soft">
								Idea Count:
							</span>
							<div className="flex items-center gap-1 p-1 bg-raised border border-line rounded-lg">
								{[10, 20, 35, 50].map((num) => (
									<button
										key={num}
										type="button"
										onClick={() => onIdeaBatchCountChange(num)}
										className={`px-3 py-1 rounded-md text-xs font-mono tabular-nums font-medium transition-colors cursor-pointer ${
											ideaBatchCount === num
												? "bg-line text-ink"
												: "text-ink-muted hover:text-ink"
										}`}
									>
										{num}
									</button>
								))}
							</div>
						</div>

						<button
							type="button"
							onClick={() => {
								setCheckedIds(new Set());
								onGenerateIdeas();
							}}
							disabled={isGeneratingIdeas || !topic.trim()}
							className={`inline-flex min-h-11 items-center gap-2 px-5 rounded-lg disabled:opacity-45 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
								ideas.length === 0
									? "bg-accent-strong hover:bg-accent-deep text-white"
									: "border border-line bg-raised hover:border-line-strong text-ink"
							}`}
						>
							{isGeneratingIdeas ? (
								<>
									<Loader2
										className="w-4 h-4 animate-spin"
										aria-hidden="true"
									/>
									Generating {ideaBatchCount} ideas
								</>
							) : (
								<>
									<Lightbulb className="w-4 h-4" aria-hidden="true" />
									{ideas.length === 0 ? "Generate" : "Generate again"}{" "}
									{ideaBatchCount} ideas
								</>
							)}
						</button>
					</div>

					{ideasError && (
						<div
							role="alert"
							className="flex items-start gap-2 rounded-lg border border-danger/40 bg-danger/10 p-3 text-xs text-danger-ink"
						>
							<AlertCircle
								className="mt-0.5 h-4 w-4 shrink-0"
								aria-hidden="true"
							/>
							<div>
								<p className="font-medium">Ideas were not generated</p>
								<p className="mt-0.5 text-danger-ink/90">{ideasError}</p>
							</div>
						</div>
					)}
				</div>

				{ideas.length === 0 && (
					<p
						role="status"
						className="rounded-xl border border-dashed border-line px-5 py-8 text-center text-sm text-ink-muted"
					>
						{isGeneratingIdeas
							? `Generating ${ideaBatchCount} ideas for this topic...`
							: "No ideas yet. Enter a topic above and generate a batch; the ideas you pick are added to the queue."}
					</p>
				)}

				{/* Multi-select Ideas Toolbar & Grid */}
				{ideas.length > 0 && (
					<div className="space-y-4">
						<div className="p-3.5 rounded-xl border border-line bg-surface flex flex-wrap items-center justify-between gap-3 sticky top-0 z-20">
							<div className="flex flex-wrap items-center gap-2">
								<div className="relative w-56">
									<Search className="w-3.5 h-3.5 text-ink-faint absolute left-2.5 top-1/2 -translate-y-1/2" />
									<input
										type="text"
										value={search}
										onChange={(e) => setSearch(e.target.value)}
										placeholder="Filter ideas..."
										className="w-full rounded-md border border-line bg-raised pl-8 pr-2.5 py-1.5 text-xs text-ink placeholder-ink-faint focus:outline-none"
									/>
								</div>
								<button
									type="button"
									onClick={() => selectRange(5)}
									className="px-2.5 py-1.5 rounded-md border border-line bg-raised hover:bg-line text-[11px] font-medium text-ink-soft cursor-pointer"
								>
									Top 5
								</button>
								<button
									type="button"
									onClick={() => selectRange(10)}
									className="px-2.5 py-1.5 rounded-md border border-line bg-raised hover:bg-line text-[11px] font-medium text-ink-soft cursor-pointer"
								>
									Top 10
								</button>
								<button
									type="button"
									onClick={() => selectRange(filteredIdeas.length)}
									className="px-2.5 py-1.5 rounded-md border border-line bg-raised hover:bg-line text-[11px] font-medium text-ink-soft cursor-pointer"
								>
									Select All ({filteredIdeas.length})
								</button>
								<button
									type="button"
									onClick={() => setCheckedIds(new Set())}
									className="px-2.5 py-1.5 rounded-md text-[11px] text-ink-muted hover:text-white cursor-pointer"
								>
									Clear
								</button>
							</div>

							<button
								type="button"
								disabled={selectedIdeasList.length === 0}
								onClick={() => {
									onQueueSelectedIdeas(selectedIdeasList);
									setCheckedIds(new Set());
								}}
								className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-accent-strong hover:bg-accent-deep disabled:opacity-40 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
							>
								<Plus className="w-3.5 h-3.5" />
								Add {selectedIdeasList.length} Selected to Workflow Queue
							</button>
						</div>

						<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
							{filteredIdeas.map((idea, idx) => {
								const isChecked = checkedIds.has(idea.id);
								const styleName =
									VIDEO_STYLE_TEMPLATES.find(
										(s) => s.id === idea.recommendedStyleId,
									)?.name ?? "Style AI";

								return (
									<article
										key={idea.id}
										onClick={() => toggleId(idea.id)}
										className={`p-4 rounded-xl border flex flex-col justify-between gap-3 cursor-pointer transition-colors ${
											isChecked
												? "border-accent bg-raised"
												: "border-line bg-surface hover:border-line-strong "
										}`}
									>
										<div className="space-y-1.5">
											<div className="flex items-center justify-between gap-2">
												<span className="text-[11px] font-mono tabular-nums text-ink-muted truncate">
													#{String(idx + 1).padStart(2, "0")} · {styleName} ·{" "}
													{idea.targetDurationSec}s
												</span>
												<input
													type="checkbox"
													checked={isChecked}
													onChange={() => toggleId(idea.id)}
													onClick={(e) => e.stopPropagation()}
													aria-label={`Select idea: ${idea.title}`}
													className="size-5 shrink-0 cursor-pointer rounded border-line-strong bg-raised accent-accent"
												/>
											</div>

											<h3 className="font-display text-sm font-semibold text-ink leading-snug">
												{idea.title}
											</h3>
											<p className="text-xs font-medium text-ink">
												“{idea.hookLine}”
											</p>
											<p className="text-xs text-ink-muted leading-relaxed line-clamp-3">
												{idea.angleRationale}
											</p>
										</div>

										<div
											className="pt-2 border-t border-line flex items-center justify-end"
											onClick={(e) => e.stopPropagation()}
										>
											<button
												type="button"
												onClick={() => onQueueSelectedIdeas([idea])}
												className="min-h-11 px-2 text-xs font-semibold text-info-ink hover:text-ink cursor-pointer"
											>
												Queue Single Idea
											</button>
										</div>
									</article>
								);
							})}
						</div>
					</div>
				)}
			</div>
		</section>
	);
}

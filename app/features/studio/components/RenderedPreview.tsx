import { useEffect, useState } from "react";
import { Clapperboard, Loader2, Pause, Play, RotateCcw } from "lucide-react";

import type { ContentItem, VideoStyleTemplate } from "../types";
import { CAPTION_CLASS, POSITION_CLASS } from "./TemplatePreview";

interface RenderedPreviewProps {
	item: ContentItem;
	template: VideoStyleTemplate;
}

// Plays the item's rendered scenes with the template's camera move, transitions,
// and captions. The MP4 itself is simulated in-memory, so this preview animates
// the same scene data the future renderer would use.
export function RenderedPreview({ item, template }: RenderedPreviewProps) {
	const scenes = item.scenes;
	const [playing, setPlaying] = useState(false);
	const [index, setIndex] = useState(0);
	const [run, setRun] = useState(0);
	const finished = !playing && run > 0 && index === scenes.length - 1;

	useEffect(() => {
		if (!playing || scenes.length === 0) return;
		const scene = scenes[index];
		const timer = setTimeout(
			() => {
				if (index < scenes.length - 1) setIndex(index + 1);
				else setPlaying(false);
			},
			Math.max(0.6, scene.durationSec) * 1000,
		);
		return () => clearTimeout(timer);
	}, [playing, index, scenes]);

	const play = () => {
		if (finished) setIndex(0);
		setRun((r) => r + 1);
		setPlaying(true);
	};

	const started = run > 0;
	const rendering = item.activeKind === "render";

	// While the render runs: a loading state, over the previous video when there is one.
	const loading = rendering ? (
		<div
			role="status"
			className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/70 px-4 text-center backdrop-blur-[2px]"
		>
			<span className="relative flex size-12 items-center justify-center">
				<span className="absolute inset-0 animate-ping rounded-full bg-accent/30" aria-hidden="true" />
				<Loader2 className="relative size-7 animate-spin text-white" aria-hidden="true" />
			</span>
			<p className="text-xs font-semibold text-white">{item.activeStep ?? "Merender video"}…</p>
			<p className="text-[11px] leading-snug text-white/70">
				{item.renderedMp4 ? "Video lama tetap ada sampai render baru selesai." : "Video muncul di sini begitu selesai."}
			</p>
			<span className="h-1 w-3/4 overflow-hidden rounded-full bg-white/15" aria-hidden="true">
				<span className="block h-full w-1/3 animate-[kz-indeterminate_1.4s_ease-in-out_infinite] rounded-full bg-accent" />
			</span>
		</div>
	) : null;

	// A real MP4 from the render service wins over the simulated scene preview.
	if (item.renderedMp4?.mp4Url) {
		return (
			<div className="relative mx-auto aspect-[9/16] w-full overflow-hidden rounded-xl border border-line bg-black">
				<video
					key={item.renderedMp4.exportId}
					src={item.renderedMp4.mp4Url}
					controls={!rendering}
					playsInline
					preload="metadata"
					aria-label={`Video ${item.title}`}
					className="absolute inset-0 size-full object-cover"
				/>
				{loading}
			</div>
		);
	}

	if (rendering) {
		return (
			<div className="relative mx-auto aspect-[9/16] w-full overflow-hidden rounded-xl border border-line bg-canvas">
				<div className="absolute inset-0 animate-pulse bg-gradient-to-b from-raised to-canvas" aria-hidden="true" />
				{loading}
			</div>
		);
	}

	if (scenes.length === 0) {
		return (
			<div className="relative mx-auto flex aspect-[9/16] w-full items-center justify-center overflow-hidden rounded-xl border border-line bg-canvas">
				{item.publishKit.coverImageUrl ? (
					<img
						src={item.publishKit.coverImageUrl}
						alt=""
						className="absolute inset-0 size-full object-cover opacity-50"
					/>
				) : null}
				<div className="relative px-4 text-center">
					<Clapperboard className="mx-auto size-6 text-ink-muted" aria-hidden="true" />
					<p className="mt-2 text-[11px] leading-snug text-ink-muted">
						No scene data yet. Run the pipeline to build this video.
					</p>
				</div>
			</div>
		);
	}

	const scene = scenes[index];
	const transition = index === 0 ? "dissolve" : scene.transitionOut.type;

	return (
		<div className="relative mx-auto aspect-[9/16] w-full overflow-hidden rounded-xl border border-line bg-canvas">
			{/* key restarts the transition and camera move on every scene and replay */}
			<div
				key={`${run}-${index}`}
				className="absolute inset-0"
				style={{
					animation: started
						? `kz-in-${transition} ${scene.transitionOut.durationSec}s ease-out both`
						: undefined,
				}}
			>
				<img
					src={scene.mediaUrl}
					alt=""
					width={270}
					height={480}
					className="size-full object-cover"
					style={{
						animation: started
							? `kz-cam-${scene.cameraMotion} ${scene.durationSec}s linear both`
							: undefined,
						animationPlayState: playing ? "running" : "paused",
					}}
				/>
			</div>

			{started && (
				<div
					key={`cap-${run}-${index}`}
					className={`absolute inset-x-3 text-center ${POSITION_CLASS[scene.caption.position]}`}
				>
					<span
						className={`inline-block ${CAPTION_CLASS[scene.caption.style]}`}
						style={{
							animation: `kz-caption-${scene.caption.animation === "type-reveal" ? "fade" : scene.caption.animation} 0.35s ease-out both`,
						}}
					>
						{scene.caption.text}
					</span>
				</div>
			)}

			<div className="absolute inset-x-3 top-3 flex gap-1" aria-hidden="true">
				{scenes.map((_, i) => (
					<span
						key={i}
						className={`h-1 flex-1 rounded-full ${started && i <= index ? "bg-white" : "bg-white/25"}`}
					/>
				))}
			</div>

			<button
				type="button"
				onClick={() => (playing ? setPlaying(false) : play())}
				aria-label={
					playing
						? `Pause ${item.title} preview`
						: finished
							? `Replay ${item.title} preview`
							: `Play ${item.title} preview`
				}
				className="absolute inset-0 flex cursor-pointer items-end justify-center pb-4 focus-visible:outline-offset-[-4px]"
			>
				<span
					className={`inline-flex size-11 items-center justify-center rounded-full bg-black/70 text-white ${
						playing
							? "opacity-0 transition-opacity hover:opacity-100 focus-visible:opacity-100"
							: ""
					}`}
				>
					{playing ? (
						<Pause className="size-5 fill-current" aria-hidden="true" />
					) : finished ? (
						<RotateCcw className="size-5" aria-hidden="true" />
					) : (
						<Play className="size-5 fill-current" aria-hidden="true" />
					)}
				</span>
			</button>

			<div className="pointer-events-none absolute inset-x-3 bottom-3 flex items-center justify-between gap-2">
				<span className="rounded bg-black/70 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-white">
					{String(index + 1).padStart(2, "0")}/{String(scenes.length).padStart(2, "0")}
				</span>
				<span className="truncate rounded bg-black/70 px-1.5 py-0.5 text-[10px] text-white">
					{template.name}
				</span>
			</div>
		</div>
	);
}

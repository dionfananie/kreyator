import { useEffect, useMemo, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";

import { STOCK_MEDIA_LIBRARY } from "../presets";
import type { CaptionStyle, VideoStyleTemplate } from "../types";

const SAMPLE_CAPTIONS = [
	"STOP SCROLLING",
	"HERE IS THE CATCH",
	"WATCH THIS PART",
	"FOLLOW FOR MORE",
];

const SCENE_COUNT = SAMPLE_CAPTIONS.length;

export const CAPTION_CLASS: Record<CaptionStyle, string> = {
	"bold-impact":
		"font-display text-xl font-extrabold uppercase leading-none text-white [text-shadow:0_2px_0_rgba(0,0,0,0.9)]",
	"minimal-editorial":
		"font-sans text-sm font-medium lowercase tracking-wide text-white [text-shadow:0_1px_6px_rgba(0,0,0,0.8)]",
	"kinetic-highlight":
		"font-display text-lg font-bold uppercase leading-tight text-black bg-white px-2 py-1",
	"outline-pop":
		"font-display text-xl font-extrabold uppercase leading-none text-transparent [-webkit-text-stroke:1.5px_white]",
};

export const POSITION_CLASS = {
	upper: "top-[12%]",
	center: "top-1/2 -translate-y-1/2",
	lower: "bottom-[14%]",
} as const;

interface TemplatePreviewProps {
	template: VideoStyleTemplate;
	autoPlay?: boolean;
}

// Plays the template's own pacing, camera move, transitions, and caption style
// over stock footage. It is a sample of the style, not the user's video.
export function TemplatePreview({
	template,
	autoPlay = false,
}: TemplatePreviewProps) {
	const scenes = useMemo(() => {
		const start = Math.max(
			0,
			STOCK_MEDIA_LIBRARY.findIndex((m) => m.url === template.previewImageUrl),
		);
		return Array.from(
			{ length: SCENE_COUNT },
			(_, i) => STOCK_MEDIA_LIBRARY[(start + i) % STOCK_MEDIA_LIBRARY.length],
		);
	}, [template.previewImageUrl]);

	const [playing, setPlaying] = useState(autoPlay);
	const [index, setIndex] = useState(0);
	const [run, setRun] = useState(autoPlay ? 1 : 0);
	const finished = !playing && run > 0 && index === SCENE_COUNT - 1;

	useEffect(() => {
		if (!playing) return;
		const timer = setTimeout(() => {
			if (index < SCENE_COUNT - 1) setIndex(index + 1);
			else setPlaying(false);
		}, template.avgSceneDurationSec * 1000);
		return () => clearTimeout(timer);
	}, [playing, index, template.avgSceneDurationSec]);

	const play = () => {
		if (finished) setIndex(0);
		setRun((r) => r + 1);
		setPlaying(true);
	};

	const transition =
		index % 2 === 0 ? template.defaultTransition : template.secondaryTransition;
	const started = run > 0;
	const dur = `${template.avgSceneDurationSec}s`;
	const trDur = `${template.transitionDurationSec}s`;

	return (
		<div className="w-full">
			<div className="relative mx-auto aspect-[9/16] w-full max-w-[200px] overflow-hidden rounded-lg border border-line bg-canvas">
				{/* key restarts both animations on every scene and every replay */}
				<div
					key={`${run}-${index}`}
					className="absolute inset-0"
					style={{
						animation: started
							? `kz-in-${index === 0 ? "dissolve" : transition} ${trDur} ease-out both`
							: undefined,
					}}
				>
					<img
						src={scenes[index].url}
						alt=""
						width={200}
						height={356}
						className="size-full object-cover"
						style={{
							animation: started
								? `kz-cam-${template.defaultCameraMotion} ${dur} linear both`
								: undefined,
							animationPlayState: playing ? "running" : "paused",
						}}
					/>
				</div>

				{started && (
					<div
						key={`cap-${run}-${index}`}
						className={`absolute inset-x-3 text-center ${POSITION_CLASS[template.defaultCaptionPosition]}`}
					>
						<span
							className={`inline-block ${CAPTION_CLASS[template.defaultCaptionStyle]}`}
							style={{
								animation: `kz-caption-${template.defaultCaptionAnimation === "type-reveal" ? "fade" : template.defaultCaptionAnimation} 0.35s ease-out both`,
							}}
						>
							{SAMPLE_CAPTIONS[index]}
						</span>
					</div>
				)}

				<div className="absolute inset-x-2 top-2 flex gap-1" aria-hidden="true">
					{scenes.map((_, i) => (
						<span
							key={i}
							className={`h-0.5 flex-1 rounded-full ${started && i <= index ? "bg-white" : "bg-white/30"}`}
						/>
					))}
				</div>

				<button
					type="button"
					onClick={() => (playing ? setPlaying(false) : play())}
					aria-label={
						playing
							? `Pause ${template.name} preview`
							: finished
								? `Replay ${template.name} preview`
								: `Play ${template.name} preview`
					}
					className="absolute inset-0 flex cursor-pointer items-end justify-center pb-3 focus-visible:outline-offset-[-4px]"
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
			</div>
			<p className="mx-auto mt-2 max-w-[200px] text-center text-[11px] leading-snug text-ink-muted">
				Sample footage and captions. Shows this style&apos;s pacing (
				{template.pacingLabel.toLowerCase()}), camera move, and transitions.
			</p>
		</div>
	);
}

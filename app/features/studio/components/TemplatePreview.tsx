import { Clapperboard } from "lucide-react";

import type { CaptionStyle, VideoStyleTemplate } from "../types";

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

const LOOK_LABEL = { biografi: "Biografi editorial", vox: "Kolase koran", whiteboard: "Whiteboard" } as const;

/** A real video made with the template (the skill's example), or its cover when there is none. */
export function TemplatePreview({ template, autoPlay = false }: TemplatePreviewProps) {
	return (
		<div className="w-full">
			<div className="relative mx-auto aspect-[9/16] w-full max-w-[200px] overflow-hidden rounded-lg border border-line bg-black">
				{template.exampleVideoUrl ? (
					<video
						key={template.exampleVideoUrl}
						src={template.exampleVideoUrl}
						poster={template.previewImageUrl || undefined}
						autoPlay={autoPlay}
						muted={autoPlay}
						loop
						playsInline
						controls
						preload="metadata"
						aria-label={`Contoh video template ${template.name}`}
						className="absolute inset-0 size-full object-cover"
					/>
				) : template.previewImageUrl ? (
					<img src={template.previewImageUrl} alt="" className="absolute inset-0 size-full object-cover" />
				) : (
					<div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-canvas px-4 text-center">
						<Clapperboard className="size-6 text-ink-muted" aria-hidden="true" />
						<p className="text-[11px] text-ink-muted">Belum ada contoh video. Tambahkan di Settings → Template video.</p>
					</div>
				)}
			</div>
			<p className="mx-auto mt-2 max-w-[200px] text-center text-[11px] leading-snug text-ink-muted">
				{template.exampleVideoUrl ? "Contoh hasil nyata template ini. " : ""}
				Gaya {LOOK_LABEL[template.look]} · {template.pacingLabel.toLowerCase()}
			</p>
		</div>
	);
}

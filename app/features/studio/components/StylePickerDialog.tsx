import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

import { VIDEO_STYLE_TEMPLATES, VO_STYLE_TEMPLATES } from "../presets";
import { TemplatePreview } from "./TemplatePreview";
import { VoiceSampleButton, VoiceSampleError } from "./VoiceSampleButton";
import type { StylePreviewRequest } from "../types";

interface StylePickerDialogProps {
	request: StylePreviewRequest;
	onClose: () => void;
}

// Template picker behind every "select style" control. Samples (audio and
// motion previews) arrive with the render and TTS adapters.
export function StylePickerDialog({
	request,
	onClose,
}: StylePickerDialogProps) {
	const dialogRef = useRef<HTMLDialogElement>(null);
	const [tab, setTab] = useState(request.tab);
	const [styleId, setStyleId] = useState(request.styleId);
	const [voStyleId, setVoStyleId] = useState(request.voStyleId);

	useEffect(() => {
		const dialog = dialogRef.current;
		if (dialog && !dialog.open) dialog.showModal();
	}, []);

	const apply = () => {
		if (tab === "video") {
			request.onApplyStyle(styleId);
		} else {
			const vo = VO_STYLE_TEMPLATES.find((v) => v.id === voStyleId);
			request.onApplyVoStyle(
				voStyleId,
				vo?.elevenLabsVoiceId,
				vo?.elevenLabsVoiceName,
			);
		}
		onClose();
	};

	return (
		<dialog
			ref={dialogRef}
			onClose={onClose}
			onClick={(e) => {
				if (e.target === dialogRef.current) onClose();
			}}
			aria-labelledby="style-picker-title"
			className="m-auto w-[min(42rem,calc(100vw-2rem))] rounded-xl border border-line bg-surface p-0 text-ink backdrop:bg-black/70"
		>
			<div className="flex items-start justify-between gap-4 border-b border-line p-4">
				<div>
					<h2
						id="style-picker-title"
						className="font-display text-base font-semibold"
					>
						{request.targetTitle ?? "Choose a style"}
					</h2>
					<p className="mt-0.5 text-xs text-ink-muted">
						Press play to see a template in motion or hear a voice sample.
					</p>
				</div>
				<button
					type="button"
					onClick={onClose}
					aria-label="Close"
					className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-line bg-raised text-ink-muted hover:text-ink"
				>
					<X className="size-4" aria-hidden="true" />
				</button>
			</div>

			<div
				role="tablist"
				aria-label="Style type"
				className="flex gap-1 border-b border-line px-4 pt-3"
			>
				{(
					[
						{ id: "video", label: "Video style" },
						{ id: "vo", label: "Voice style" },
					] as const
				).map((t) => (
					<button
						key={t.id}
						type="button"
						role="tab"
						aria-selected={tab === t.id}
						onClick={() => setTab(t.id)}
						className={`-mb-px min-h-10 cursor-pointer border-b-2 px-3 text-sm font-medium transition-colors ${
							tab === t.id
								? "border-accent text-ink"
								: "border-transparent text-ink-muted hover:text-ink"
						}`}
					>
						{t.label}
					</button>
				))}
			</div>

			<div className="max-h-[50vh] overflow-y-auto p-4">
				{tab === "video" ? (
					<div className="flex flex-col gap-4 sm:flex-row">
						<div className="sm:w-[200px] sm:shrink-0">
							<TemplatePreview
								key={styleId}
								template={
									VIDEO_STYLE_TEMPLATES.find((v) => v.id === styleId) ??
									VIDEO_STYLE_TEMPLATES[0]
								}
								autoPlay
							/>
						</div>
						<div
							role="radiogroup"
							aria-label="Video style"
							className="grid flex-1 grid-cols-1 content-start gap-2"
						>
							{VIDEO_STYLE_TEMPLATES.map((tpl) => (
								<label
									key={tpl.id}
									className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-accent ${
										styleId === tpl.id
											? "border-accent bg-raised"
											: "border-line bg-raised/60 hover:border-line-strong"
									}`}
								>
									<input
										type="radio"
										name="video-style"
										value={tpl.id}
										checked={styleId === tpl.id}
										onChange={() => setStyleId(tpl.id)}
										className="sr-only"
									/>
									<img
										src={tpl.previewImageUrl}
										alt=""
										width={40}
										height={72}
										loading="lazy"
										className="h-[72px] w-10 shrink-0 rounded-md bg-canvas object-cover"
									/>
									<span className="min-w-0">
										<span className="block truncate text-sm font-semibold">
											{tpl.name}
										</span>
										<span className="block text-xs text-ink-muted">
											{tpl.tagline}
										</span>
										<span className="mt-1 block font-mono text-[11px] text-ink-faint">
											{tpl.pacingLabel}
										</span>
									</span>
								</label>
							))}
						</div>
					</div>
				) : (
					<div
						role="radiogroup"
						aria-label="Voice style"
						className="grid grid-cols-1 gap-2 sm:grid-cols-2"
					>
						{VO_STYLE_TEMPLATES.map((vo) => (
							<div key={vo.id} className="relative">
								<label
									className={`block cursor-pointer rounded-xl border p-3 pr-14 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-accent ${
										voStyleId === vo.id
											? "border-accent bg-raised"
											: "border-line bg-raised/60 hover:border-line-strong"
									}`}
								>
									<input
										type="radio"
										name="vo-style"
										value={vo.id}
										checked={voStyleId === vo.id}
										onChange={() => setVoStyleId(vo.id)}
										className="sr-only"
									/>
									<span className="block truncate text-sm font-semibold">
										{vo.name}
									</span>
									<span className="mt-0.5 block text-xs text-ink-muted">
										{vo.elevenLabsVoiceName} · {vo.toneLabel}
									</span>
								</label>
								<div className="absolute right-2 top-2">
									<VoiceSampleButton
										voiceId={vo.elevenLabsVoiceId}
										name={vo.elevenLabsVoiceName}
									/>
								</div>
								<div className="px-3 pb-1">
									<VoiceSampleError voiceId={vo.elevenLabsVoiceId} />
								</div>
							</div>
						))}
					</div>
				)}
			</div>

			<div className="flex flex-wrap justify-end gap-2 border-t border-line p-4">
				<button
					type="button"
					onClick={onClose}
					className="min-h-10 cursor-pointer rounded-lg border border-line bg-raised px-4 text-sm font-medium text-ink-soft hover:border-line-strong"
				>
					Cancel
				</button>
				<button
					type="button"
					onClick={apply}
					className="min-h-10 cursor-pointer rounded-lg bg-accent-strong px-4 text-sm font-semibold text-white transition-colors hover:bg-accent-deep"
				>
					{request.applyButtonLabel ?? "Apply"}
				</button>
			</div>
		</dialog>
	);
}

import { useEffect, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";

import { VO_STYLE_TEMPLATES } from "../presets";
import { TemplatePreview } from "./TemplatePreview";
import { VoiceSampleButton, VoiceSampleError } from "./VoiceSampleButton";
import type { ElevenLabsVoice, StylePreviewRequest } from "../types";
import { allVideoTemplates, useVideoTemplates } from "../video-templates";

interface StylePickerDialogProps {
	request: StylePreviewRequest;
	onClose: () => void;
	/** Voices to choose from: the user's ElevenLabs account when connected, else the built-in list. */
	voices: ElevenLabsVoice[];
	voicesFromAccount: boolean;
}

// Template picker behind every "select style" control. Samples (audio and
// motion previews) arrive with the render and TTS adapters.
export function StylePickerDialog({
	request,
	onClose,
	voices,
	voicesFromAccount,
}: StylePickerDialogProps) {
	const dialogRef = useRef<HTMLDialogElement>(null);
	useVideoTemplates();
	const [tab, setTab] = useState(request.tab);
	const [styleId, setStyleId] = useState(request.styleId);
	const [voStyleId, setVoStyleId] = useState(request.voStyleId);
	const [voiceId, setVoiceId] = useState(request.elevenLabsVoiceId || "");
	const [query, setQuery] = useState("");
	const shownVoices = useMemo(() => {
		const q = query.trim().toLowerCase();
		return q
			? voices.filter((v) => `${v.name} ${v.tone} ${v.category}`.toLowerCase().includes(q))
			: voices;
	}, [voices, query]);
	const chosenVoice = voices.find((v) => v.voiceId === voiceId);

	useEffect(() => {
		const dialog = dialogRef.current;
		if (dialog && !dialog.open) dialog.showModal();
	}, []);

	const apply = () => {
		if (tab === "video") {
			request.onApplyStyle(styleId);
		} else {
			request.onApplyVoStyle(voStyleId, chosenVoice?.voiceId, chosenVoice?.name);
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
									allVideoTemplates().find((v) => v.id === styleId) ??
									allVideoTemplates()[0]
								}
								autoPlay
							/>
						</div>
						<div
							role="radiogroup"
							aria-label="Video style"
							className="grid flex-1 grid-cols-1 content-start gap-2"
						>
							{allVideoTemplates().map((tpl) => (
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
					<div className="space-y-5">
						<section>
							<h3 className="mb-2 text-xs font-semibold text-ink-soft">Gaya penyampaian</h3>
							<div role="radiogroup" aria-label="Voice style" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
								{VO_STYLE_TEMPLATES.map((vo) => (
									<label
										key={vo.id}
										className={`block cursor-pointer rounded-xl border p-3 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-accent ${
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
										<span className="block truncate text-sm font-semibold">{vo.name}</span>
										<span className="mt-0.5 block text-xs text-ink-muted">{vo.toneLabel}</span>
									</label>
								))}
							</div>
						</section>

						<section>
							<div className="mb-2 flex flex-wrap items-center justify-between gap-2">
								<h3 className="text-xs font-semibold text-ink-soft">
									Suara Indonesia dari akun ElevenLabs-mu{voicesFromAccount ? ` (${voices.length})` : ""}
								</h3>
								<label className="relative">
									<span className="sr-only">Cari suara</span>
									<Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-ink-faint" aria-hidden="true" />
									<input
										type="search"
										value={query}
										onChange={(e) => setQuery(e.target.value)}
										placeholder="Cari suara…"
										className="min-h-8 w-44 rounded-md border border-line bg-raised pl-7 pr-2 text-xs text-ink placeholder-ink-faint focus:border-accent focus:outline-none"
									/>
								</label>
							</div>
							{!voicesFromAccount ? (
								<p className="mb-2 text-xs text-ink-muted">
									Hubungkan ElevenLabs di Settings → Connector untuk memilih suara. Tanpa ElevenLabs, video dirender tanpa voice over.
								</p>
							) : voices.length === 0 ? (
								<p className="mb-2 text-xs text-ink-muted">
									Belum ada suara Indonesia di akun ElevenLabs-mu. Tambahkan dari Voice Library ElevenLabs (filter bahasa Indonesia), lalu buka lagi dialog ini.
								</p>
							) : (
								<p className="mb-2 text-xs text-ink-muted">
									Hanya suara berbahasa Indonesia dan suara milikmu (klon) yang ditampilkan.
									{!voiceId && " Belum memilih: voice over memakai suara pertama di daftar ini."}
								</p>
							)}
							<div role="radiogroup" aria-label="Suara" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
								{shownVoices.map((v) => (
									<div key={v.voiceId} className="relative">
										<label
											className={`block cursor-pointer rounded-xl border p-3 pr-14 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-accent ${
												voiceId === v.voiceId
													? "border-accent bg-raised"
													: "border-line bg-raised/60 hover:border-line-strong"
											}`}
										>
											<input
												type="radio"
												name="vo-voice"
												value={v.voiceId}
												checked={voiceId === v.voiceId}
												onChange={() => setVoiceId(v.voiceId)}
												className="sr-only"
											/>
											<span className="block truncate text-sm font-semibold">{v.name}</span>
											<span className="mt-0.5 block truncate text-xs text-ink-muted">
												{v.own ? "Suara milikmu · " : ""}
												{v.tone}
											</span>
										</label>
										<div className="absolute right-2 top-2">
											<VoiceSampleButton voiceId={v.voiceId} name={v.name} previewUrl={v.previewUrl} />
										</div>
										<div className="px-3 pb-1">
											<VoiceSampleError voiceId={v.voiceId} />
										</div>
									</div>
								))}
								{voices.length > 0 && shownVoices.length === 0 && (
									<p className="text-xs text-ink-muted">Tidak ada suara yang cocok.</p>
								)}
							</div>
						</section>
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

import { Loader2, Play, Square } from "lucide-react";

import { toggleSample, useSampleState } from "../voice-sample";

interface VoiceSampleButtonProps {
	voiceId: string;
	name: string;
	/** Public ElevenLabs preview clip; when set it plays directly. */
	previewUrl?: string;
	className?: string;
}

export function VoiceSampleButton({
	voiceId,
	name,
	previewUrl,
	className = "",
}: VoiceSampleButtonProps) {
	const s = useSampleState();
	const mine = s.id === voiceId;
	const status = mine ? s.status : "idle";
	const label =
		status === "playing" || status === "loading"
			? `Stop sample of ${name}`
			: `Play sample of ${name}`;

	return (
		<>
			<button
				type="button"
				aria-label={label}
				aria-busy={status === "loading"}
				title={status === "error" ? (s.error ?? undefined) : label}
				onClick={(e) => {
					e.stopPropagation();
					void toggleSample(voiceId, previewUrl);
				}}
				className={`inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border bg-raised transition-colors hover:border-line-strong ${
					status === "playing"
						? "border-accent text-accent"
						: "border-line text-ink-soft hover:text-ink"
				} ${status === "error" ? "border-danger/60 text-danger-ink" : ""} ${className}`}
			>
				{status === "loading" ? (
					<Loader2 className="size-4 animate-spin" aria-hidden="true" />
				) : status === "playing" ? (
					<Square className="size-3.5 fill-current" aria-hidden="true" />
				) : (
					<Play className="size-4 fill-current" aria-hidden="true" />
				)}
			</button>
			{status === "error" && (
				<span role="alert" className="sr-only">
					{s.error}
				</span>
			)}
		</>
	);
}

export function VoiceSampleError({ voiceId }: { voiceId: string }) {
	const s = useSampleState();
	if (s.id !== voiceId || s.status !== "error") return null;
	return (
		<p className="mt-1 text-[11px] leading-snug text-danger-ink">{s.error}</p>
	);
}

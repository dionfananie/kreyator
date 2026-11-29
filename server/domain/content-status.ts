// Pipeline stages for one content item. The backend owns every transition:
// nothing (AI output, UI) sets a stage directly, it asks `canMove`.

export const STAGES = [
	"draft",
	"idea",
	"researching",
	"researched",
	"script_generating",
	"script_review",
	"script_approved",
	"storyboard_generating",
	"asset_generating",
	"voice_generating",
	"voice_ready",
	"rendering",
	"quality_check",
	"revision_required",
	"completed",
	"failed",
] as const;

export type Stage = (typeof STAGES)[number];

const NEXT: Record<Stage, readonly Stage[]> = {
	draft: ["idea", "researching", "script_generating", "failed"],
	idea: ["researching", "script_generating", "failed"],
	researching: ["researched", "failed"],
	researched: ["script_generating", "failed"],
	script_generating: ["script_review", "failed"],
	script_review: ["script_approved", "script_generating", "failed"],
	// Editing or rewriting the script reopens it for review from any later waiting stage.
	script_approved: ["storyboard_generating", "script_review", "script_generating", "failed"],
	storyboard_generating: ["asset_generating", "failed"],
	// Without ElevenLabs a storyboard can still go straight to rendering (silent video).
	asset_generating: ["voice_generating", "rendering", "script_review", "script_generating", "failed"],
	voice_generating: ["voice_ready", "failed"],
	// A new voice can be generated again before rendering.
	voice_ready: ["rendering", "voice_generating", "script_review", "script_generating", "failed"],
	rendering: ["quality_check", "failed"],
	quality_check: ["completed", "revision_required", "failed"],
	revision_required: ["rendering", "voice_generating", "script_generating", "script_review"],
	completed: ["revision_required", "rendering", "voice_generating", "script_review", "script_generating"],
	// Retry goes back to `failed_stage`; see `retryTarget`.
	failed: [],
};

export const isStage = (value: string): value is Stage =>
	(STAGES as readonly string[]).includes(value);

export const canMove = (from: Stage, to: Stage) => NEXT[from].includes(to);

/**
 * Where a failed item resumes. A failure inside a generating stage goes back to
 * the waiting stage before it, so the user (or Start) can run that step again;
 * staying in "*_generating" with no job would leave the item stuck.
 */
const RESUME_FROM: Partial<Record<Stage, Stage>> = {
	researching: "draft",
	script_generating: "idea",
	storyboard_generating: "script_approved",
	voice_generating: "asset_generating",
	// A failed render resumes with the storyboard ready to render again.
	rendering: "asset_generating",
	quality_check: "asset_generating",
};

export const retryTarget = (failedStage: Stage | null): Stage =>
	failedStage && failedStage !== "failed" ? (RESUME_FROM[failedStage] ?? failedStage) : "draft";

/** Stages where the pipeline waits for the user instead of running. */
export const WAITING_FOR_USER: readonly Stage[] = [
	"idea",
	"script_review",
	"revision_required",
	"completed",
];

/** The coarse status the Projects list shows (`projects.status`). */
export function listStatus(
	stage: Stage,
): "draft" | "in_progress" | "failed" {
	if (stage === "failed") return "failed";
	if (
		stage === "researching" ||
		stage.endsWith("_generating") ||
		stage === "rendering" ||
		stage === "quality_check"
	)
		return "in_progress";
	return "draft";
}

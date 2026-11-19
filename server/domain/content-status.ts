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
	script_approved: ["storyboard_generating", "failed"],
	storyboard_generating: ["asset_generating", "failed"],
	asset_generating: ["voice_generating", "failed"],
	voice_generating: ["rendering", "failed"],
	rendering: ["quality_check", "failed"],
	quality_check: ["completed", "revision_required", "failed"],
	revision_required: ["rendering", "script_generating"],
	completed: ["revision_required"],
	// Retry goes back to `failed_stage`; see `retryTarget`.
	failed: [],
};

export const isStage = (value: string): value is Stage =>
	(STAGES as readonly string[]).includes(value);

export const canMove = (from: Stage, to: Stage) => NEXT[from].includes(to);

/** Where a failed item resumes: the stage it was in when it failed. */
export const retryTarget = (failedStage: Stage | null): Stage =>
	failedStage && failedStage !== "failed" ? failedStage : "draft";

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

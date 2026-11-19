import {
	WorkflowEntrypoint,
	type WorkflowEvent,
	type WorkflowStep,
} from "cloudflare:workers";

import type { AppEnv, JobParams } from "../env";
import { runJob } from "../pipeline";

// One workflow instance per production job. The step is durable: if the Worker
// restarts or a provider fails with a retryable error, Workflows re-runs it.
// Approval waits happen between jobs (the user starts the next one), so a
// workflow never sits idle holding state for a human.
export class ContentWorkflow extends WorkflowEntrypoint<AppEnv, JobParams> {
	async run(event: WorkflowEvent<JobParams>, step: WorkflowStep) {
		await step.do(
			"run-job",
			{ retries: { limit: 2, delay: "10 seconds", backoff: "exponential" }, timeout: "10 minutes" },
			() => runJob(this.env, event.payload),
		);
	}
}

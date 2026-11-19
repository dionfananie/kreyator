/** Bindings and secrets the Worker reads, on top of the generated `Env`. */
export type AppEnv = CloudflareEnvironment & {
	/** Set in production by the Workflows binding; absent in `npm run dev`. */
	CONTENT_WORKFLOW?: Workflow<JobParams>;
	OPENROUTER_API_KEY?: string;
	AI_MODEL?: string;
};

export interface JobParams {
	jobId: string;
	/** ideas: how many ideas to make. script: optional revision feedback. */
	count?: number;
	feedback?: string;
}

import type { ProviderEnv } from "./providers";

/** Bindings and secrets the Worker reads, on top of the generated `Env`. */
export type AppEnv = CloudflareEnvironment &
	ProviderEnv & {
		/** Set in production by the Workflows binding; absent in `npm run dev`. */
		CONTENT_WORKFLOW?: Workflow<JobParams>;
		/** Derives the AES key that protects users' own keys and OAuth tokens. */
		CONNECTOR_ENCRYPTION_KEY?: string;
		/** Public origin of the app (e.g. https://kreyator.example), used for OAuth client metadata. */
		PUBLIC_ORIGIN?: string;
		/**
		 * ElevenLabs OAuth client_id: the HTTPS URL of our client metadata
		 * document. Unset in production (PUBLIC_ORIGIN serves it); local dev uses a
		 * public static copy because ElevenLabs cannot fetch localhost.
		 */
		ELEVENLABS_OAUTH_CLIENT_ID_URL?: string;
		/** Render service as a Cloudflare Container (production). */
		RENDER?: DurableObjectNamespace<import("./render/container").RenderContainer>;
		/** Render service URL for local dev (`docker run -p 8080:8080 kreyator-render:dev`). */
		RENDER_URL?: string;
		RENDER_TOKEN?: string;
		/** R2 bucket for rendered MP4s (and later audio and images). */
		MEDIA?: R2Bucket;
	};

export interface JobParams {
	jobId: string;
	/** ideas: how many ideas to make. script: optional revision feedback. */
	count?: number;
	feedback?: string;
	/** publish: the publication row this job sends to Tebar. */
	publicationId?: string;
	/** ideas: what the user typed on the Ideas screen, copied into each idea's meta. */
	brief?: {
		topic: string;
		platform?: string;
		goal?: string;
		contextInstruction?: string;
		styleId?: string;
		voStyleId?: string;
	};
}

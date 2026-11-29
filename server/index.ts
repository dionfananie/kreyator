import { createRequestHandler } from "react-router";

declare global {
	interface CloudflareEnvironment extends Env {}
	interface ImportMeta {
		env: {
			MODE: string;
			DEV: boolean;
			PROD: boolean;
		};
	}
}

declare module "react-router" {
	export interface AppLoadContext {
		cloudflare: {
			env: CloudflareEnvironment;
			ctx: ExecutionContext;
		};
	}
}

// @ts-expect-error - virtual module provided by rsbuild-plugin-react-router
import * as serverBuild from "virtual/react-router/server-build";

const requestHandler = createRequestHandler(serverBuild, import.meta.env.MODE);

// Cloudflare Workflows and Containers need their classes exported from the Worker entry.
export { ContentWorkflow } from "./workflows/content-workflow";
export { RenderContainer } from "./render/container";

export default {
	fetch(request, env, ctx) {
		return requestHandler(request, {
			cloudflare: { env, ctx },
		});
	},
} satisfies ExportedHandler<CloudflareEnvironment>;

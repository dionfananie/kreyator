import { Container } from "@cloudflare/containers";

import type { AppEnv } from "../env";

// The render service (render/Dockerfile) as a Cloudflare Container. Each
// instance renders one video at a time; it sleeps after a few idle minutes so
// it is billed only while it works or waits for the next job.
//
// Only the Worker entry (server/index.ts) imports this file: it needs
// `cloudflare:workers`, which `npm run dev` (Node) does not have. The pipeline
// talks to it through server/render/client.ts.
export class RenderContainer extends Container<AppEnv> {
	defaultPort = 8080;
	sleepAfter = "5m";
	enableInternet = false;
}

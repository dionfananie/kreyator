import { api } from "../../server/api/app";
import type { AppEnv } from "../../server/env";
import type { Route } from "./+types/api.v1.catchall";

// Everything under /api/v1 that has no dedicated route goes to the Hono app.
const forward = ({ request, context }: Route.LoaderArgs | Route.ActionArgs) =>
	api.fetch(request, context.cloudflare.env as AppEnv, context.cloudflare.ctx);

export const loader = (args: Route.LoaderArgs) => forward(args);
export const action = (args: Route.ActionArgs) => forward(args);

import { getAuth } from "../../server/auth";
import type { Route } from "./+types/api.auth";

// Better Auth owns everything under /api/auth/* (Google sign-in, session, sign out).

export function loader({ request, context }: Route.LoaderArgs) {
	return getAuth(context.cloudflare.env, request).handler(request);
}

export function action({ request, context }: Route.ActionArgs) {
	return getAuth(context.cloudflare.env, request).handler(request);
}

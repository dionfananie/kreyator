import { ApiError } from "./http";

/**
 * Cookie-authenticated writes must come from our own pages. SameSite=Lax
 * already blocks most cross-site posts; this closes the rest.
 */
export function requireSameOrigin(request: Request) {
	const origin = request.headers.get("Origin");
	if (origin && origin !== new URL(request.url).origin)
		throw new ApiError(403, "CROSS_ORIGIN", "Cross-origin request blocked.");
}

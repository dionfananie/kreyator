import { betterAuth } from "better-auth";

import { ApiError } from "./http";
import { ensureWorkspace } from "./repositories/workspaces";

type AuthEnv = CloudflareEnvironment & {
	GOOGLE_CLIENT_ID?: string;
	GOOGLE_CLIENT_SECRET?: string;
	DEV_EMAIL_LOGIN?: string;
	/** Extra origins allowed to call auth, comma separated (local testing, e.g. http://127.0.0.1:4173). */
	BETTER_AUTH_TRUSTED_ORIGINS?: string;
};

export const googleConfigured = (env: AuthEnv) =>
	Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

/** Email + password sign-in exists only for local testing (DEV_EMAIL_LOGIN=1 in .dev.vars). */
export const devEmailLogin = (env: AuthEnv) => env.DEV_EMAIL_LOGIN === "1";

// D1 bindings exist per request, so the auth instance is built per env.
const cache = new WeakMap<object, ReturnType<typeof build>>();

function build(env: AuthEnv, origin: string) {
	const baseURL = env.BETTER_AUTH_URL || origin;
	return betterAuth({
		database: env.DB,
		secret: env.BETTER_AUTH_SECRET,
		baseURL,
		trustedOrigins: [
			baseURL,
			...(env.BETTER_AUTH_TRUSTED_ORIGINS ?? "")
				.split(",")
				.map((o) => o.trim())
				.filter(Boolean),
		],
		socialProviders: googleConfigured(env)
			? {
					google: {
						clientId: env.GOOGLE_CLIENT_ID!,
						clientSecret: env.GOOGLE_CLIENT_SECRET!,
						prompt: "select_account",
					},
				}
			: {},
		emailAndPassword: { enabled: devEmailLogin(env) },
		user: { deleteUser: { enabled: true } },
		session: {
			expiresIn: 60 * 60 * 24 * 30,
			updateAge: 60 * 60 * 24,
		},
		databaseHooks: {
			user: {
				create: {
					after: async (user) => {
						await ensureWorkspace(env.DB, user);
					},
				},
			},
		},
	});
}

export function getAuth(env: CloudflareEnvironment, request: Request) {
	const key = env as object;
	let auth = cache.get(key);
	if (!auth) {
		auth = build(env as AuthEnv, new URL(request.url).origin);
		cache.set(key, auth);
	}
	return auth;
}

export interface SessionUser {
	id: string;
	name: string;
	email: string;
	image: string | null;
}

export interface Viewer {
	user: SessionUser;
	workspaceId: string;
}

export async function getViewer(
	env: CloudflareEnvironment,
	request: Request,
): Promise<Viewer | null> {
	const session = await getAuth(env, request).api.getSession({
		headers: request.headers,
	});
	if (!session) return null;
	const { id, name, email, image } = session.user;
	const workspaceId = await ensureWorkspace(env.DB, { id, name });
	return { user: { id, name, email, image: image ?? null }, workspaceId };
}

/** For /api/v1 routes: the signed-in viewer or a 401 JSON error. */
export async function requireViewer(
	env: CloudflareEnvironment,
	request: Request,
): Promise<Viewer> {
	const viewer = await getViewer(env, request);
	if (!viewer)
		throw new ApiError(401, "UNAUTHENTICATED", "Sign in to continue.");
	return viewer;
}

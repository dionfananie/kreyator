import { decryptSecret, encryptSecret, randomToken } from "./crypto";
import type { AppEnv } from "./env";
import { ApiError } from "./http";

// OAuth 2.1 with PKCE for connectors, the way an MCP client (a Claude.ai
// plugin) connects: Kreyator registers itself with the provider's
// registration endpoint, the user signs in on the provider's own page, and the
// tokens are stored encrypted. No client secret exists (public client).
//
// Tebar: https://api.tebar.app/.well-known/oauth-authorization-server
// Its REST API accepts the OAuth access token as a Bearer token, like an API key.
//
// ElevenLabs: https://api.elevenlabs.io/.well-known/oauth-authorization-server
// No registration endpoint; it supports Client ID Metadata Documents instead:
// the client_id is the HTTPS URL of a JSON document we publish (see
// clientMetadata below), which ElevenLabs fetches to learn our redirect URIs.

interface ProviderOAuth {
	name: string;
	authorize: string;
	token: string;
	/** Dynamic client registration endpoint (Tebar). */
	register?: string;
	/** Client ID Metadata Document URL used as client_id (ElevenLabs). */
	clientIdUrl?: string;
	scope: string;
	/** RFC 8707 resource indicator, the MCP server the token is for. */
	resource: string;
}

/** PROVIDER_BASE_URL points everything at the test mock, as for the REST clients. */
type OAuthEnv = { PROVIDER_BASE_URL?: string; ELEVENLABS_OAUTH_CLIENT_ID_URL?: string; PUBLIC_ORIGIN?: string };

const PROVIDERS: Record<string, (env: OAuthEnv) => ProviderOAuth> = {
	tebar: (env) => {
		const base = env.PROVIDER_BASE_URL ?? "https://api.tebar.app";
		return {
			name: "Tebar",
			authorize: `${base}/oauth/authorize`,
			token: `${base}/oauth/token`,
			register: `${base}/oauth/register`,
			scope: "read write",
			resource: "https://api.tebar.app/mcp",
		};
	},
	elevenlabs: (env) => {
		const mock = env.PROVIDER_BASE_URL;
		return {
			name: "ElevenLabs",
			authorize: mock ? `${mock}/el/oauth/authorize` : "https://elevenlabs.io/app/oauth/authorize",
			token: mock ? `${mock}/el/oauth/token` : "https://api.us.elevenlabs.io/v1/oauth/token",
			// Production serves the document itself; local dev points at a public copy.
			clientIdUrl:
				env.ELEVENLABS_OAUTH_CLIENT_ID_URL ??
				(env.PUBLIC_ORIGIN ? `${env.PUBLIC_ORIGIN}/oauth/client-metadata.json` : undefined),
			scope: "text_to_speech voice_generation user_read",
			resource: "https://api.elevenlabs.io/v1/mcp",
		};
	},
};

/**
 * Our Client ID Metadata Document (served at /oauth/client-metadata.json and,
 * for local dev, published as a static copy). The client_id inside must equal
 * the URL it is served from.
 */
export function clientMetadata(clientIdUrl: string, redirectOrigins: string[]) {
	return {
		client_id: clientIdUrl,
		client_name: "Kreyator",
		client_uri: new URL(clientIdUrl).origin,
		redirect_uris: redirectOrigins.flatMap((o) => OAUTH_PROVIDERS.map((p) => callbackUri(o, p))),
		grant_types: ["authorization_code", "refresh_token"],
		response_types: ["code"],
		token_endpoint_auth_method: "none",
	};
}

export const OAUTH_PROVIDERS = Object.keys(PROVIDERS);

const STATE_TTL_MS = 10 * 60 * 1000;
/** Refresh this long before expiry so a request never starts with a dying token. */
const REFRESH_MARGIN_MS = 5 * 60 * 1000;

/** What connector_secrets holds for an OAuth connection (encrypted as JSON). */
export interface OAuthSecret {
	type: "oauth";
	accessToken: string;
	refreshToken: string | null;
	expiresAt: number | null;
	clientId: string;
	redirectUri: string;
	scope: string | null;
}

function config(provider: string, env: OAuthEnv = {}) {
	const p = PROVIDERS[provider];
	if (!p) throw new ApiError(404, "UNKNOWN_PROVIDER", "Connector ini tidak mendukung OAuth.");
	return p(env);
}

const b64url = (bytes: Uint8Array) =>
	btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function pkcePair() {
	const verifier = randomToken("", 48);
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
	return { verifier, challenge: b64url(new Uint8Array(digest)) };
}

async function postForm(url: string, form: Record<string, string>) {
	try {
		return await fetch(url, {
			method: "POST",
			headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
			body: new URLSearchParams(form).toString(),
			signal: AbortSignal.timeout(20_000),
		});
	} catch {
		throw new ApiError(504, "OAUTH_UNREACHABLE", "Tidak bisa menghubungi server login. Coba lagi.", true);
	}
}

/**
 * Our client id for this redirect URI, registered with the provider on first
 * use. Cached per authorization server too: a client id from the test mock must
 * never be sent to the real provider (or the other way round).
 */
async function clientFor(env: AppEnv, provider: string, redirectUri: string) {
	const p = config(provider, env);
	if (p.clientIdUrl) return p.clientIdUrl;
	if (!p.register)
		throw new ApiError(503, "OAUTH_NOT_CONFIGURED", `Login ${p.name} belum disiapkan di server (dokumen klien belum dipublikasikan).`);
	const cacheKey = `${provider}|${p.register}`;
	const known = await env.DB
		.prepare("select client_id from oauth_clients where provider = ? and redirect_uri = ?")
		.bind(cacheKey, redirectUri)
		.first<{ client_id: string }>();
	if (known) return known.client_id;
	let res: Response;
	try {
		res = await fetch(p.register, {
			method: "POST",
			headers: { "Content-Type": "application/json", Accept: "application/json" },
			body: JSON.stringify({
				client_name: "Kreyator",
				redirect_uris: [redirectUri],
				grant_types: ["authorization_code", "refresh_token"],
				response_types: ["code"],
				token_endpoint_auth_method: "none",
				scope: p.scope,
			}),
			signal: AbortSignal.timeout(20_000),
		});
	} catch {
		throw new ApiError(504, "OAUTH_UNREACHABLE", `Tidak bisa menghubungi ${p.name}. Coba lagi.`, true);
	}
	const body = (await res.json().catch(() => ({}))) as { client_id?: string; error_description?: string };
	if (!res.ok || !body.client_id) {
		console.error(`[oauth] ${provider} registration failed ${res.status}: ${body.error_description ?? ""}`);
		throw new ApiError(502, "OAUTH_REGISTRATION_FAILED", `${p.name} menolak pendaftaran Kreyator. Coba lagi nanti.`);
	}
	await env.DB
		.prepare("insert or ignore into oauth_clients (provider, redirect_uri, client_id, created_at) values (?, ?, ?, ?)")
		.bind(cacheKey, redirectUri, body.client_id, Date.now())
		.run();
	return body.client_id;
}

export const callbackUri = (origin: string, provider: string) =>
	`${origin}/api/v1/connectors/${provider}/oauth/callback`;

/** Step 1: remember a fresh PKCE verifier and state, return the provider's sign-in URL. */
export async function startOAuth(env: AppEnv, userId: string, provider: string, origin: string) {
	const p = config(provider, env);
	if (!env.CONNECTOR_ENCRYPTION_KEY)
		throw new ApiError(503, "PROVIDER_NOT_CONFIGURED", "Penyimpanan kunci belum disiapkan di server.");
	const redirectUri = callbackUri(origin, provider);
	const clientId = await clientFor(env, provider, redirectUri);
	const { verifier, challenge } = await pkcePair();
	const state = randomToken("", 24);
	const now = Date.now();
	await env.DB.batch([
		env.DB.prepare("delete from oauth_states where expires_at < ?").bind(now),
		env.DB
			.prepare(
				"insert into oauth_states (state, user_id, provider, code_verifier, redirect_uri, expires_at) values (?, ?, ?, ?, ?, ?)",
			)
			.bind(state, userId, provider, verifier, redirectUri, now + STATE_TTL_MS),
	]);
	const url = new URL(p.authorize);
	url.search = new URLSearchParams({
		response_type: "code",
		client_id: clientId,
		redirect_uri: redirectUri,
		scope: p.scope,
		state,
		code_challenge: challenge,
		code_challenge_method: "S256",
		resource: p.resource,
	}).toString();
	return url.toString();
}

interface TokenResponse {
	access_token?: string;
	refresh_token?: string;
	expires_in?: number;
	scope?: string;
	error?: string;
	error_description?: string;
}

function toSecret(t: TokenResponse, clientId: string, redirectUri: string, keepRefresh?: string | null): OAuthSecret {
	if (!t.access_token) throw new ApiError(502, "OAUTH_TOKEN_MISSING", "Server login tidak mengembalikan token.");
	return {
		type: "oauth",
		accessToken: t.access_token,
		refreshToken: t.refresh_token ?? keepRefresh ?? null,
		expiresAt: typeof t.expires_in === "number" ? Date.now() + t.expires_in * 1000 : null,
		clientId,
		redirectUri,
		scope: t.scope ?? null,
	};
}

async function saveSecret(env: AppEnv, userId: string, provider: string, secret: OAuthSecret) {
	const sealed = await encryptSecret(env.CONNECTOR_ENCRYPTION_KEY!, JSON.stringify(secret));
	await env.DB
		.prepare(
			`insert into connector_secrets (user_id, provider, iv, ciphertext, created_at) values (?, ?, ?, ?, ?)
			 on conflict (user_id, provider) do update set iv = excluded.iv, ciphertext = excluded.ciphertext, created_at = excluded.created_at`,
		)
		.bind(userId, provider, sealed.iv, sealed.ciphertext, Date.now())
		.run();
}

/** Step 2: the provider sent the user back. Check the state, swap the code for tokens, store them. */
export async function finishOAuth(env: AppEnv, userId: string, provider: string, code: string, state: string) {
	const p = config(provider, env);
	const row = await env.DB
		.prepare("select user_id, provider, code_verifier, redirect_uri, expires_at from oauth_states where state = ?")
		.bind(state)
		.first<{ user_id: string; provider: string; code_verifier: string; redirect_uri: string; expires_at: number }>();
	// Single use: gone whatever happens next.
	await env.DB.prepare("delete from oauth_states where state = ?").bind(state).run();
	if (!row || row.user_id !== userId || row.provider !== provider || row.expires_at < Date.now())
		throw new ApiError(400, "OAUTH_STATE_INVALID", "Sesi login sudah kedaluwarsa atau tidak cocok. Coba hubungkan lagi.");
	const clientId = await clientFor(env, provider, row.redirect_uri);
	const res = await postForm(p.token, {
		grant_type: "authorization_code",
		code,
		redirect_uri: row.redirect_uri,
		client_id: clientId,
		code_verifier: row.code_verifier,
		resource: p.resource,
	});
	const body = (await res.json().catch(() => ({}))) as TokenResponse;
	if (!res.ok) {
		console.error(`[oauth] ${provider} token exchange failed ${res.status}: ${body.error ?? ""} ${body.error_description ?? ""}`);
		throw new ApiError(502, "OAUTH_EXCHANGE_FAILED", `${p.name} menolak login ini. Coba hubungkan lagi.`);
	}
	await saveSecret(env, userId, provider, toSecret(body, clientId, row.redirect_uri));
}

export function parseStoredSecret(plain: string): OAuthSecret | { type: "key"; key: string } {
	if (plain.startsWith("{")) {
		try {
			const v = JSON.parse(plain) as OAuthSecret;
			if (v.type === "oauth" && v.accessToken) return v;
		} catch {
			// an API key that happens to start with "{" falls through
		}
	}
	return { type: "key", key: plain };
}

/** A usable access token, refreshed first when it is about to expire. */
export async function freshAccessToken(env: AppEnv, userId: string, provider: string, secret: OAuthSecret) {
	if (!secret.expiresAt || secret.expiresAt - REFRESH_MARGIN_MS > Date.now()) return secret.accessToken;
	if (!secret.refreshToken)
		throw new ApiError(409, "NOT_CONNECTED", `Login ${config(provider, env).name} sudah habis. Hubungkan lagi di Settings.`);
	const p = config(provider, env);
	const res = await postForm(p.token, {
		grant_type: "refresh_token",
		refresh_token: secret.refreshToken,
		client_id: secret.clientId,
		resource: p.resource,
	});
	const body = (await res.json().catch(() => ({}))) as TokenResponse;
	if (!res.ok) {
		console.error(`[oauth] ${provider} refresh failed ${res.status}: ${body.error ?? ""}`);
		throw new ApiError(409, "NOT_CONNECTED", `Login ${p.name} sudah habis. Hubungkan lagi di Settings.`);
	}
	const next = toSecret(body, secret.clientId, secret.redirectUri, secret.refreshToken);
	await saveSecret(env, userId, provider, next);
	return next.accessToken;
}

/** Decrypts a stored secret (helper for the connector repository). */
export const openSecret = (env: AppEnv, value: { iv: string; ciphertext: string }) =>
	decryptSecret(env.CONNECTOR_ENCRYPTION_KEY!, value);

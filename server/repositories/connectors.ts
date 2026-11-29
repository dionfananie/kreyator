import { decryptSecret, encryptSecret } from "../crypto";
import { freshAccessToken, parseStoredSecret } from "../oauth";
import { probeMcp } from "../providers/tebar";
import {
	CONNECTORS,
	LLM_CONNECTORS,
	type ConnectorId,
	type ConnectorState,
} from "../connectors";
import type { AppEnv } from "../env";
import { ApiError } from "../http";
import { verify } from "../providers";

export interface ConnectorView {
	provider: ConnectorId;
	method: "product" | "user_key";
	state: ConnectorState | "unknown";
	/** False when the server has no key for this connector yet. */
	available: boolean;
	/** user_key connectors: how the user linked it. */
	linkedVia?: "oauth" | "key" | null;
	detail: string | null;
	checkedAt: number | null;
}

/** Minimum gap between paid test calls per user and connector. */
const TEST_COOLDOWN_MS = 10_000;

const productKey = (env: AppEnv, id: ConnectorId): string | undefined => {
	const name = CONNECTORS[id].secret;
	return name ? (env as unknown as Record<string, string | undefined>)[name] : undefined;
};

const isAvailable = (env: AppEnv, id: ConnectorId) =>
	CONNECTORS[id].method === "product"
		? Boolean(productKey(env, id))
		: Boolean(env.CONNECTOR_ENCRYPTION_KEY);

export async function listConnectors(env: AppEnv, userId: string) {
	const { results } = await env.DB
		.prepare("select provider, state, detail, checked_at from connector_status where user_id = ?")
		.bind(userId)
		.all<{ provider: string; state: ConnectorState; detail: string | null; checked_at: number }>();
	const byId = new Map(results.map((r) => [r.provider, r]));
	const connectors: ConnectorView[] = (Object.keys(CONNECTORS) as ConnectorId[]).map((provider) => {
		const s = byId.get(provider);
		return {
			provider,
			method: CONNECTORS[provider].method,
			state: s?.state ?? "unknown",
			available: isAvailable(env, provider),
			detail: s?.detail ?? null,
			checkedAt: s?.checked_at ?? null,
		};
	});
	for (const c of connectors)
		if (c.method === "user_key" && c.state !== "unknown")
			c.linkedVia = await linkKind(env, userId, c.provider).catch(() => null);
	return { connectors };
}

async function setStatus(
	db: D1Database,
	userId: string,
	id: ConnectorId,
	state: ConnectorState,
	detail: string | null,
) {
	await db
		.prepare(
			`insert into connector_status (user_id, provider, state, method, detail, checked_at)
			 values (?, ?, ?, ?, ?, ?)
			 on conflict (user_id, provider) do update set
			   state = excluded.state, detail = excluded.detail, checked_at = excluded.checked_at`,
		)
		.bind(userId, id, state, CONNECTORS[id].method, detail, Date.now())
		.run();
}

/** Product connectors: switch the feature on. No paid call; "test" makes one. */
export async function connectProduct(env: AppEnv, userId: string, id: ConnectorId) {
	if (CONNECTORS[id].method !== "product")
		throw new ApiError(400, "NEEDS_KEY", "Connector ini perlu kunci milikmu.");
	if (!productKey(env, id))
		throw new ApiError(
			503,
			"PROVIDER_NOT_CONFIGURED",
			"Connector ini belum tersedia di server. Coba lagi nanti.",
		);
	await setStatus(env.DB, userId, id, "connected", "Aktif memakai kunci Kreyator.");
}

/** User-key connectors: verify with one real call, then store encrypted. */
export async function connectWithKey(env: AppEnv, userId: string, id: ConnectorId, key: string) {
	if (CONNECTORS[id].method !== "user_key")
		throw new ApiError(400, "NO_KEY_NEEDED", "Connector ini tidak memakai kunci milikmu.");
	if (!env.CONNECTOR_ENCRYPTION_KEY)
		throw new ApiError(503, "PROVIDER_NOT_CONFIGURED", "Penyimpanan kunci belum disiapkan di server.");
	const message = await verify(id, key, env);
	const sealed = await encryptSecret(env.CONNECTOR_ENCRYPTION_KEY, key);
	await env.DB.batch([
		env.DB
			.prepare(
				`insert into connector_secrets (user_id, provider, iv, ciphertext, created_at)
				 values (?, ?, ?, ?, ?)
				 on conflict (user_id, provider) do update set
				   iv = excluded.iv, ciphertext = excluded.ciphertext, created_at = excluded.created_at`,
			)
			.bind(userId, id, sealed.iv, sealed.ciphertext, Date.now()),
	]);
	await setStatus(env.DB, userId, id, "connected", message);
}

export async function disconnect(env: AppEnv, userId: string, id: ConnectorId) {
	await env.DB.batch([
		env.DB.prepare("delete from connector_status where user_id = ? and provider = ?").bind(userId, id),
		env.DB.prepare("delete from connector_secrets where user_id = ? and provider = ?").bind(userId, id),
	]);
}

async function isConnected(db: D1Database, userId: string, id: ConnectorId) {
	const row = await db
		.prepare("select state, tested_at from connector_status where user_id = ? and provider = ?")
		.bind(userId, id)
		.first<{ state: string; tested_at: number | null }>();
	return row;
}

/** The key to use for this user and connector, or a clear error. */
export async function keyFor(env: AppEnv, userId: string, id: ConnectorId): Promise<string> {
	const status = await isConnected(env.DB, userId, id);
	if (status?.state !== "connected")
		throw new ApiError(409, "NOT_CONNECTED", "Hubungkan connector ini di Settings dulu.");
	if (CONNECTORS[id].method === "product") {
		const key = productKey(env, id);
		if (!key)
			throw new ApiError(503, "PROVIDER_NOT_CONFIGURED", "Connector ini belum tersedia di server.");
		return key;
	}
	if (!env.CONNECTOR_ENCRYPTION_KEY)
		throw new ApiError(503, "PROVIDER_NOT_CONFIGURED", "Penyimpanan kunci belum disiapkan di server.");
	const row = await env.DB
		.prepare("select iv, ciphertext from connector_secrets where user_id = ? and provider = ?")
		.bind(userId, id)
		.first<{ iv: string; ciphertext: string }>();
	if (!row) throw new ApiError(409, "NOT_CONNECTED", "Kunci belum disimpan. Hubungkan lagi.");
	const secret = parseStoredSecret(await decryptSecret(env.CONNECTOR_ENCRYPTION_KEY, row));
	// OAuth tokens work wherever the API key did (Tebar REST takes either as Bearer).
	return secret.type === "oauth" ? freshAccessToken(env, userId, id, secret) : secret.key;
}

/** How the user's own connector is linked: an OAuth sign-in or a pasted API key. */
export async function linkKind(env: AppEnv, userId: string, id: ConnectorId): Promise<"oauth" | "key" | null> {
	if (!env.CONNECTOR_ENCRYPTION_KEY) return null;
	const row = await env.DB
		.prepare("select iv, ciphertext from connector_secrets where user_id = ? and provider = ?")
		.bind(userId, id)
		.first<{ iv: string; ciphertext: string }>();
	if (!row) return null;
	return parseStoredSecret(await decryptSecret(env.CONNECTOR_ENCRYPTION_KEY, row)).type;
}

/** The provider's MCP server, where OAuth tokens are meant to be used. */
const mcpUrl = (env: AppEnv, id: ConnectorId) =>
	id === "tebar"
		? `${env.PROVIDER_BASE_URL ?? "https://api.tebar.app"}/mcp`
		: `${env.PROVIDER_BASE_URL ?? "https://api.elevenlabs.io"}/v1/mcp`;

/**
 * Read-only proof of an OAuth token on both doors: the REST API (what Kreyator
 * calls today) and the MCP server (what Claude.ai plugins call). Never posts.
 */
async function checkOAuthLink(env: AppEnv, id: ConnectorId, token: string) {
	let rest: string;
	let restOk = true;
	try {
		rest = await verify(id, token, env, { bearer: true });
	} catch (err) {
		restOk = false;
		rest = err instanceof ApiError ? err.message : "gagal";
	}
	const mcp = await probeMcp(mcpUrl(env, id), token);
	return {
		ok: restOk || mcp.ok,
		restOk,
		message: `REST: ${restOk ? rest : `ditolak (${rest})`}. MCP: ${mcp.ok ? `${mcp.tools} tool tersedia` : `gagal (${mcp.error})`}.`,
	};
}

/**
 * After a successful OAuth sign-in: mark the connector connected, then prove
 * the token with read-only calls. A token neither door accepts leaves "error".
 */
export async function markOAuthConnected(env: AppEnv, userId: string, id: ConnectorId) {
	await setStatus(env.DB, userId, id, "connected", "Terhubung lewat OAuth.");
	try {
		const check = await checkOAuthLink(env, id, await keyFor(env, userId, id));
		await setStatus(env.DB, userId, id, check.ok ? "connected" : "error", `Terhubung lewat OAuth. ${check.message}`);
		return check.ok ? { ok: true as const } : { ok: false as const, message: check.message };
	} catch (err) {
		const message = err instanceof ApiError ? err.message : "Token OAuth tidak bisa dipakai.";
		await setStatus(env.DB, userId, id, "error", message);
		return { ok: false as const, message };
	}
}

/** A real call through the connector. Cooldown stops repeated paid calls. */
export async function testConnector(env: AppEnv, userId: string, id: ConnectorId) {
	const status = await isConnected(env.DB, userId, id);
	if (status?.tested_at && Date.now() - status.tested_at < TEST_COOLDOWN_MS)
		throw new ApiError(429, "TOO_FAST", "Tunggu beberapa detik sebelum uji lagi.", true);
	const key = await keyFor(env, userId, id);
	// Start the cooldown before the paid call, so a failing test cannot be spammed either.
	await env.DB
		.prepare("update connector_status set tested_at = ? where user_id = ? and provider = ?")
		.bind(Date.now(), userId, id)
		.run();
	if (CONNECTORS[id].method === "user_key" && (await linkKind(env, userId, id)) === "oauth") {
		const check = await checkOAuthLink(env, id, key);
		await setStatus(env.DB, userId, id, check.ok ? "connected" : "error", check.message);
		if (!check.ok) throw new ApiError(400, "KEY_REJECTED", check.message);
		return check.message;
	}
	try {
		const message = await verify(id, key, env);
		await setStatus(env.DB, userId, id, "connected", message);
		return message;
	} catch (err) {
		// A user's own rejected key is theirs to fix; anything else stays "connected".
		if (err instanceof ApiError && err.code === "KEY_REJECTED")
			await setStatus(env.DB, userId, id, "error", err.message);
		throw err;
	}
}

/** The connected LLMs for a user that the server can also reach, in fallback order. */
export async function connectedLlms(env: AppEnv, userId: string): Promise<ConnectorId[]> {
	const { results } = await env.DB
		.prepare("select provider from connector_status where user_id = ? and state = 'connected'")
		.bind(userId)
		.all<{ provider: string }>();
	const on = new Set(results.map((r) => r.provider));
	return LLM_CONNECTORS.filter((id) => on.has(id) && productKey(env, id));
}

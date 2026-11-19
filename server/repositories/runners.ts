import type {
	ConnectorView,
	ConnectorsResponse,
	JobView,
	RunnerView,
} from "../../app/features/settings/model";
import {
	CONNECTORS,
	CONNECTOR_STATES,
	RUNNER_ONLINE_MS,
	isConnectorId,
	type ConnectorId,
	type ConnectorState,
} from "../connectors";
import { newId, pairingCode, randomToken, sha256Hex } from "../crypto";
import { ApiError } from "../http";

const PAIRING_TTL_MS = 10 * 60_000;
/** A job a runner claimed but never finished is failed after this long. */
const JOB_RUNNING_TIMEOUT_MS = 3 * 60_000;
/** A queued job no runner picked up is failed after this long. */
const JOB_QUEUED_TIMEOUT_MS = 10 * 60_000;

// ---- pairing ----

export async function createPairing(db: D1Database, userId: string) {
	const code = pairingCode();
	const expiresAt = Date.now() + PAIRING_TTL_MS;
	await db
		.prepare(
			"insert into runner_pairings (code_hash, user_id, expires_at) values (?, ?, ?)",
		)
		.bind(await sha256Hex(code), userId, expiresAt)
		.run();
	return { code, expiresAt };
}

/** Exchanges a one-time code for a runner token. The token is returned once. */
export async function redeemPairing(
	db: D1Database,
	input: { code: string; name: string; platform: string; version: string | null },
) {
	const codeHash = await sha256Hex(input.code.trim().toUpperCase());
	const now = Date.now();
	const claim = await db
		.prepare(
			`update runner_pairings set used_at = ?
			 where code_hash = ? and used_at is null and expires_at > ?
			 returning user_id`,
		)
		.bind(now, codeHash, now)
		.first<{ user_id: string }>();
	if (!claim)
		throw new ApiError(
			400,
			"PAIRING_CODE_INVALID",
			"Kode pairing salah, sudah dipakai, atau kedaluwarsa. Buat kode baru di Settings.",
		);

	const token = randomToken("krr_");
	const runnerId = newId();
	await db
		.prepare(
			`insert into runners (id, user_id, name, platform, version, token_hash, created_at, last_seen_at)
			 values (?, ?, ?, ?, ?, ?, ?, ?)`,
		)
		.bind(
			runnerId,
			claim.user_id,
			input.name.slice(0, 80) || "Runner",
			input.platform.slice(0, 40) || "unknown",
			input.version?.slice(0, 20) ?? null,
			await sha256Hex(token),
			now,
			now,
		)
		.run();
	return { runnerId, token };
}

// ---- runner auth ----

export interface RunnerAuth {
	runnerId: string;
	userId: string;
}

export async function requireRunner(
	db: D1Database,
	request: Request,
): Promise<RunnerAuth> {
	const header = request.headers.get("Authorization") ?? "";
	const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
	if (!token.startsWith("krr_"))
		throw new ApiError(401, "RUNNER_UNAUTHENTICATED", "Runner token missing.");
	const row = await db
		.prepare(
			"select id, user_id from runners where token_hash = ? and revoked_at is null",
		)
		.bind(await sha256Hex(token))
		.first<{ id: string; user_id: string }>();
	if (!row)
		throw new ApiError(
			401,
			"RUNNER_REVOKED",
			"This runner is not paired anymore. Pair it again from Settings.",
		);
	return { runnerId: row.id, userId: row.user_id };
}

export async function revokeRunner(
	db: D1Database,
	userId: string,
	runnerId: string,
) {
	const res = await db
		.prepare(
			"update runners set revoked_at = ? where id = ? and user_id = ? and revoked_at is null",
		)
		.bind(Date.now(), runnerId, userId)
		.run();
	if (!res.meta.changes)
		throw new ApiError(404, "RUNNER_NOT_FOUND", "Runner tidak ditemukan.");
}

// ---- heartbeat ----

export interface ConnectorReport {
	provider: ConnectorId;
	state: ConnectorState;
	detail: string | null;
}

export function parseReports(raw: unknown): ConnectorReport[] {
	if (!Array.isArray(raw)) return [];
	const out: ConnectorReport[] = [];
	for (const r of raw.slice(0, 20)) {
		if (!r || typeof r !== "object") continue;
		const { provider, state, detail } = r as Record<string, unknown>;
		if (!isConnectorId(provider)) continue;
		if (!CONNECTOR_STATES.includes(state as ConnectorState)) continue;
		out.push({
			provider,
			state: state as ConnectorState,
			detail: typeof detail === "string" ? detail.slice(0, 300) : null,
		});
	}
	return out;
}

function upsertStatus(
	db: D1Database,
	auth: RunnerAuth,
	r: ConnectorReport,
	now: number,
) {
	return db
		.prepare(
			`insert into connector_status (user_id, provider, state, method, detail, runner_id, checked_at)
			 values (?, ?, ?, ?, ?, ?, ?)
			 on conflict (user_id, provider) do update set
			   state = excluded.state, method = excluded.method, detail = excluded.detail,
			   runner_id = excluded.runner_id, checked_at = excluded.checked_at`,
		)
		.bind(
			auth.userId,
			r.provider,
			r.state,
			CONNECTORS[r.provider].method,
			r.detail,
			auth.runnerId,
			now,
		);
}

export interface ClaimedJob {
	id: string;
	kind: string;
	payload: unknown;
}

export async function heartbeat(
	db: D1Database,
	auth: RunnerAuth,
	input: { version: string | null; reports: ConnectorReport[] },
): Promise<ClaimedJob[]> {
	const now = Date.now();
	await db.batch([
		db
			.prepare(
				"update runners set last_seen_at = ?, version = coalesce(?, version) where id = ?",
			)
			.bind(now, input.version, auth.runnerId),
		...input.reports.map((r) => upsertStatus(db, auth, r, now)),
	]);
	const { results } = await db
		.prepare(
			`update runner_jobs
			 set state = 'running', runner_id = ?, attempts = attempts + 1, updated_at = ?
			 where id in (
			   select id from runner_jobs
			   where user_id = ? and state = 'queued'
			   order by created_at limit 5
			 )
			 returning id, kind, payload`,
		)
		.bind(auth.runnerId, now, auth.userId)
		.all<{ id: string; kind: string; payload: string }>();
	return results.map((j) => ({
		id: j.id,
		kind: j.kind,
		payload: JSON.parse(j.payload),
	}));
}

// ---- jobs ----

export type JobKind = "connector.test" | "connector.disconnect";

export async function createJob(
	db: D1Database,
	userId: string,
	kind: JobKind,
	payload: Record<string, unknown>,
): Promise<string> {
	const id = newId();
	const now = Date.now();
	await db
		.prepare(
			`insert into runner_jobs (id, user_id, kind, payload, created_at, updated_at)
			 values (?, ?, ?, ?, ?, ?)`,
		)
		.bind(id, userId, kind, JSON.stringify(payload), now, now)
		.run();
	return id;
}

export async function finishJob(
	db: D1Database,
	auth: RunnerAuth,
	jobId: string,
	input: {
		ok: boolean;
		result: Record<string, unknown> | null;
		errorCode: string | null;
		errorMessage: string | null;
		report: ConnectorReport | null;
	},
) {
	const now = Date.now();
	const res = await db
		.prepare(
			`update runner_jobs
			 set state = ?, result = ?, error_code = ?, error_message = ?, updated_at = ?
			 where id = ? and user_id = ? and runner_id = ? and state = 'running'`,
		)
		.bind(
			input.ok ? "succeeded" : "failed",
			input.result ? JSON.stringify(input.result) : null,
			input.ok ? null : (input.errorCode ?? "RUNNER_ERROR").slice(0, 60),
			input.ok ? null : (input.errorMessage ?? "").slice(0, 500),
			now,
			jobId,
			auth.userId,
			auth.runnerId,
		)
		.run();
	if (!res.meta.changes)
		throw new ApiError(404, "JOB_NOT_FOUND", "Job not found or not running.");
	if (input.report) await upsertStatus(db, auth, input.report, now).run();
}

async function anyRunnerOnline(db: D1Database, userId: string) {
	const row = await db
		.prepare(
			"select 1 as ok from runners where user_id = ? and revoked_at is null and last_seen_at > ? limit 1",
		)
		.bind(userId, Date.now() - RUNNER_ONLINE_MS)
		.first();
	return Boolean(row);
}

export async function getJob(
	db: D1Database,
	userId: string,
	jobId: string,
): Promise<JobView> {
	const row = await db
		.prepare(
			`select id, kind, payload, state, result, error_code, error_message, created_at, updated_at
			 from runner_jobs where id = ? and user_id = ?`,
		)
		.bind(jobId, userId)
		.first<{
			id: string;
			kind: string;
			payload: string;
			state: JobView["state"];
			result: string | null;
			error_code: string | null;
			error_message: string | null;
			created_at: number;
			updated_at: number;
		}>();
	if (!row) throw new ApiError(404, "JOB_NOT_FOUND", "Job tidak ditemukan.");

	const now = Date.now();
	const expired =
		(row.state === "running" && now - row.updated_at > JOB_RUNNING_TIMEOUT_MS) ||
		(row.state === "queued" && now - row.created_at > JOB_QUEUED_TIMEOUT_MS);
	if (expired) {
		row.state = "failed";
		row.error_code = "RUNNER_TIMEOUT";
		row.error_message = "Runner tidak menyelesaikan tugas ini. Coba lagi.";
		await db
			.prepare(
				"update runner_jobs set state = 'failed', error_code = ?, error_message = ?, updated_at = ? where id = ?",
			)
			.bind(row.error_code, row.error_message, now, row.id)
			.run();
	}
	const payload = JSON.parse(row.payload) as { provider?: string };
	return {
		id: row.id,
		kind: row.kind,
		state: row.state,
		provider: payload.provider ?? null,
		result: row.result ? JSON.parse(row.result) : null,
		errorCode: row.error_code,
		errorMessage: row.error_message,
		runnerOnline: await anyRunnerOnline(db, userId),
	};
}

// ---- read model for Settings ----

export async function listConnectors(
	db: D1Database,
	userId: string,
): Promise<ConnectorsResponse> {
	const now = Date.now();
	const [runners, statuses] = await db.batch<Record<string, unknown>>([
		db
			.prepare(
				`select id, name, platform, version, last_seen_at from runners
				 where user_id = ? and revoked_at is null order by created_at`,
			)
			.bind(userId),
		db
			.prepare(
				"select provider, state, method, detail, checked_at from connector_status where user_id = ?",
			)
			.bind(userId),
	]);
	const runnerViews: RunnerView[] = runners.results.map((r) => ({
		id: r.id as string,
		name: r.name as string,
		platform: r.platform as string,
		version: (r.version as string | null) ?? null,
		lastSeenAt: (r.last_seen_at as number | null) ?? null,
		online: now - ((r.last_seen_at as number | null) ?? 0) < RUNNER_ONLINE_MS,
	}));
	const byProvider = new Map(
		statuses.results.map((s) => [s.provider as string, s]),
	);
	const hasRunner = runnerViews.length > 0;
	const connectors: ConnectorView[] = (
		Object.keys(CONNECTORS) as ConnectorId[]
	).map((provider) => {
		const s = byProvider.get(provider);
		return {
			provider,
			method: CONNECTORS[provider].method,
			// Without a paired runner nothing can be connected, whatever was stored.
			state:
				s && hasRunner ? (s.state as ConnectorView["state"]) : "unknown",
			detail: s && hasRunner ? ((s.detail as string | null) ?? null) : null,
			checkedAt: s ? (s.checked_at as number) : null,
		};
	});
	return { runners: runnerViews, connectors };
}

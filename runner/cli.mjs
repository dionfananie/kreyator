#!/usr/bin/env node
// Kreyator runner: links this computer to your Kreyator account and runs work
// that needs your own CLI logins and keys. Credentials never leave this machine.
//
//   npm run runner -- pair <CODE> --url <app url>
//   npm run runner -- connect <provider>
//   npm run runner -- disconnect <provider>
//   npm run runner -- status
//   npm run runner -- start
//   npm run runner -- unpair
import { hostname, platform, arch } from "node:os";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { unlinkSync } from "node:fs";
import { join } from "node:path";

import {
	PROVIDERS,
	ProviderError,
	connect,
	disconnect,
	methodOf,
	providerName,
	status,
	statusAll,
	test,
} from "./providers.mjs";
import { DIR, loadConfig, saveConfig, stamp } from "./store.mjs";

const VERSION = "0.1.0";
const HEARTBEAT_MS = 3_000;
const REPORT_EVERY_MS = 60_000;

const [, , command, ...rest] = process.argv;

function flag(name) {
	const i = rest.indexOf(`--${name}`);
	return i >= 0 ? rest[i + 1] : undefined;
}

function askSecret(question) {
	return new Promise((resolve) => {
		let muted = false;
		const output = new Writable({
			write(chunk, enc, cb) {
				if (!muted) process.stdout.write(chunk, enc);
				cb();
			},
		});
		const rl = createInterface({ input: process.stdin, output, terminal: true });
		rl.question(question, (answer) => {
			rl.close();
			process.stdout.write("\n");
			resolve(answer);
		});
		muted = true;
	});
}

async function api(path, { method = "POST", body, token, url } = {}) {
	const cfg = loadConfig();
	const base = url ?? cfg.url;
	const res = await fetch(new URL(path, base), {
		method,
		headers: {
			"Content-Type": "application/json",
			...(token ?? cfg.token ? { Authorization: `Bearer ${token ?? cfg.token}` } : {}),
		},
		body: body ? JSON.stringify(body) : undefined,
		signal: AbortSignal.timeout(20_000),
	});
	const data = await res.json().catch(() => ({}));
	if (!res.ok) {
		const err = new Error(data?.error?.message ?? `HTTP ${res.status}`);
		err.status = res.status;
		err.code = data?.error?.code;
		throw err;
	}
	return data;
}

function requirePaired() {
	const cfg = loadConfig();
	if (!cfg.token || !cfg.url) {
		console.error("Runner belum dipasangkan. Buat kode di Settings > Connector, lalu jalankan: npm run runner -- pair <KODE> --url <alamat app>");
		process.exit(1);
	}
	return cfg;
}

async function cmdPair() {
	const code = rest.find((a) => !a.startsWith("--") && a !== flag("url"));
	const url = flag("url") ?? "http://localhost:4173";
	if (!code) {
		console.error("Pakai: npm run runner -- pair <KODE> --url <alamat app>");
		process.exit(1);
	}
	const name = flag("name") ?? hostname();
	const data = await api("/api/v1/runner/pair", {
		url,
		token: "",
		body: { code, name, platform: `${platform()}-${arch()}`, version: VERSION },
	});
	saveConfig({ ...loadConfig(), url, runnerId: data.runnerId, token: data.token, name });
	console.log(`Terpasang sebagai "${name}" ke ${url}.`);
	console.log("Jalankan sekarang: npm run runner -- start");
}

async function cmdStatus() {
	const cfg = loadConfig();
	console.log(cfg.token ? `Terpasang ke ${cfg.url} sebagai "${cfg.name}".` : "Belum dipasangkan.");
	console.log(`Data lokal: ${DIR}\n`);
	const rows = await statusAll();
	for (const r of rows) {
		console.log(
			`${providerName(r.provider).padEnd(18)} ${methodOf(r.provider).padEnd(4)} ${r.state.padEnd(14)} ${r.detail ?? ""}`,
		);
	}
}

function requireProvider() {
	const id = rest[0];
	if (!PROVIDERS.includes(id)) {
		console.error(`Pilih provider: ${PROVIDERS.join(", ")}`);
		process.exit(1);
	}
	return id;
}

async function runJob(job) {
	const provider = job.payload?.provider;
	try {
		if (!PROVIDERS.includes(provider))
			throw new ProviderError("UNKNOWN_PROVIDER", "Provider tidak dikenal.");
		let result;
		if (job.kind === "connector.test") {
			result = await test(provider);
		} else if (job.kind === "connector.disconnect") {
			disconnect(provider);
			result = { message: `${providerName(provider)} diputus dari Kreyator.` };
		} else {
			throw new ProviderError("UNKNOWN_JOB", `Jenis tugas tidak dikenal: ${job.kind}`);
		}
		await api(`/api/v1/runner/jobs/${job.id}/result`, {
			body: { ok: true, result, connector: await status(provider) },
		});
		console.log(`[ok] ${job.kind} ${provider}: ${result.message}`);
	} catch (err) {
		const code = err instanceof ProviderError ? err.code : "RUNNER_ERROR";
		await api(`/api/v1/runner/jobs/${job.id}/result`, {
			body: {
				ok: false,
				errorCode: code,
				errorMessage: err.message,
				connector: provider && PROVIDERS.includes(provider) ? await status(provider) : null,
			},
		}).catch((e) => console.error(`Gagal melapor hasil: ${e.message}`));
		console.log(`[gagal] ${job.kind} ${provider}: ${err.message}`);
	}
}

async function cmdStart() {
	const cfg = requirePaired();
	console.log(`Runner "${cfg.name}" jalan, terhubung ke ${cfg.url}. Ctrl+C untuk berhenti.`);
	let lastReport = 0;
	let lastStamp = "";
	let offline = false;
	for (;;) {
		const now = Date.now();
		const s = stamp();
		const due = now - lastReport > REPORT_EVERY_MS || s !== lastStamp;
		try {
			const connectors = due ? await statusAll() : undefined;
			const { jobs } = await api("/api/v1/runner/heartbeat", {
				body: { version: VERSION, connectors },
			});
			if (due) {
				lastReport = now;
				lastStamp = s;
			}
			if (offline) console.log("Tersambung lagi.");
			offline = false;
			for (const job of jobs) await runJob(job);
			if (jobs.length) lastReport = 0;
		} catch (err) {
			if (err.code === "RUNNER_REVOKED" || err.status === 401) {
				console.error("Runner ini sudah dicabut dari Settings. Pasangkan lagi dengan kode baru.");
				process.exit(1);
			}
			if (!offline) console.error(`Tidak bisa menghubungi ${cfg.url}: ${err.message}. Mencoba lagi...`);
			offline = true;
		}
		await new Promise((r) => setTimeout(r, offline ? HEARTBEAT_MS * 3 : HEARTBEAT_MS));
	}
}

function cmdUnpair() {
	try {
		unlinkSync(join(DIR, "config.json"));
	} catch {
		// already gone
	}
	console.log("Pairing dihapus dari komputer ini. Kunci provider tetap tersimpan; hapus dengan disconnect.");
}

const commands = {
	pair: cmdPair,
	status: cmdStatus,
	start: cmdStart,
	unpair: cmdUnpair,
	connect: async () => {
		const ok = await connect(requireProvider(), askSecret);
		process.exitCode = ok ? 0 : 1;
	},
	disconnect: async () => {
		const id = requireProvider();
		disconnect(id);
		console.log(`${providerName(id)} diputus dari Kreyator.`);
	},
};

const fn = commands[command];
if (!fn) {
	console.log(`Kreyator runner ${VERSION}

Perintah:
  pair <KODE> --url <alamat app>   pasangkan komputer ini (kode dari Settings > Connector)
  start                            jalankan runner (biarkan terbuka)
  connect <provider>               hubungkan: ${PROVIDERS.join(", ")}
  disconnect <provider>            putuskan provider dari Kreyator
  status                           lihat status semua connector
  unpair                           hapus pairing dari komputer ini`);
	process.exit(command ? 1 : 0);
}

try {
	await fn();
} catch (err) {
	console.error(err.message);
	process.exit(1);
}

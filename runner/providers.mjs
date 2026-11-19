// What each connector needs on this computer. Keep ids in sync with server/connectors.ts.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

import { deleteKey, loadConfig, loadKeys, setDisabled, setKey } from "./store.mjs";

const PROMPT = "Reply with exactly the word OK and nothing else.";

export class ProviderError extends Error {
	constructor(code, message) {
		super(message);
		this.code = code;
	}
}

/** Runs a command without a shell. Resolves even on failure; `missing` if not installed. */
export function run(cmd, args, { timeoutMs = 30_000, interactive = false } = {}) {
	return new Promise((resolve) => {
		let child;
		try {
			child = spawn(cmd, args, {
				cwd: interactive ? process.cwd() : tmpdir(),
				stdio: interactive ? "inherit" : ["ignore", "pipe", "pipe"],
				env: process.env,
			});
		} catch {
			resolve({ code: -1, stdout: "", stderr: "", missing: true });
			return;
		}
		let stdout = "";
		let stderr = "";
		let timedOut = false;
		child.stdout?.on("data", (d) => (stdout += d));
		child.stderr?.on("data", (d) => (stderr += d));
		const timer = interactive
			? null
			: setTimeout(() => {
					timedOut = true;
					child.kill("SIGTERM");
				}, timeoutMs);
		child.on("error", (err) => {
			if (timer) clearTimeout(timer);
			resolve({ code: -1, stdout, stderr: String(err), missing: err.code === "ENOENT" });
		});
		child.on("close", (code) => {
			if (timer) clearTimeout(timer);
			resolve({ code: code ?? -1, stdout, stderr, timedOut, missing: false });
		});
	});
}

const lastLine = (s) => s.trim().split("\n").filter(Boolean).at(-1) ?? "";

function cliReply(res, name) {
	if (res.missing) throw new ProviderError("NOT_INSTALLED", `${name} CLI belum terpasang.`);
	if (res.timedOut) throw new ProviderError("TIMEOUT", `${name} tidak menjawab dalam batas waktu.`);
	if (res.code !== 0)
		throw new ProviderError(
			"PROVIDER_ERROR",
			lastLine(res.stderr || res.stdout).slice(0, 300) || `${name} keluar dengan kode ${res.code}.`,
		);
	return lastLine(res.stdout).slice(0, 200);
}

async function http(url, init, name) {
	let res;
	try {
		res = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
	} catch (err) {
		const timeout = err?.name === "TimeoutError";
		throw new ProviderError(
			timeout ? "TIMEOUT" : "UNREACHABLE",
			timeout ? `${name} tidak menjawab dalam batas waktu.` : `Tidak bisa menghubungi ${name}.`,
		);
	}
	return res;
}

function needKey(id, name) {
	const key = loadKeys()[id];
	if (!key) throw new ProviderError("SIGNED_OUT", `Kunci ${name} belum disimpan di runner.`);
	return key;
}

async function expectOk(res, name) {
	if (res.ok) return;
	if (res.status === 401 || res.status === 403)
		throw new ProviderError("KEY_REJECTED", `${name} menolak kunci (${res.status}).`);
	if (res.status === 429)
		throw new ProviderError("QUOTA", `${name}: batas pemakaian tercapai (429).`);
	throw new ProviderError("PROVIDER_ERROR", `${name} menjawab ${res.status}.`);
}

// ---- providers ----

const cliProviders = {
	claude: {
		name: "Claude",
		bin: "claude",
		install: "npm install -g @anthropic-ai/claude-code",
		async signedIn() {
			const res = await run("claude", ["auth", "status"], { timeoutMs: 20_000 });
			if (res.missing) return null;
			try {
				return JSON.parse(res.stdout).loggedIn === true;
			} catch {
				return false;
			}
		},
		login: () => run("claude", ["auth", "login"], { interactive: true }),
		test: () =>
			run("claude", ["-p", PROMPT, "--model", "haiku", "--output-format", "text"], {
				timeoutMs: 120_000,
			}),
	},
	chatgpt: {
		name: "ChatGPT (Codex)",
		bin: "codex",
		install: "npm install -g @openai/codex",
		async signedIn() {
			const res = await run("codex", ["login", "status"], { timeoutMs: 20_000 });
			if (res.missing) return null;
			return res.code === 0;
		},
		login: () => run("codex", ["login"], { interactive: true }),
		test: () =>
			run("codex", ["exec", "--skip-git-repo-check", "--sandbox", "read-only", PROMPT], {
				timeoutMs: 180_000,
			}),
	},
	gemini: {
		name: "Gemini",
		bin: "gemini",
		install: "npm install -g @google/gemini-cli",
		async signedIn() {
			const res = await run("gemini", ["--version"], { timeoutMs: 20_000 });
			if (res.missing) return null;
			return (
				existsSync(join(homedir(), ".gemini", "oauth_creds.json")) ||
				Boolean(process.env.GEMINI_API_KEY)
			);
		},
		login: () => {
			console.log('Pilih "Sign in with Google" di Gemini CLI, lalu ketik /quit setelah berhasil.');
			return run("gemini", [], { interactive: true });
		},
		test: () => run("gemini", ["-p", PROMPT, "-o", "text"], { timeoutMs: 180_000 }),
	},
};

const keyProviders = {
	deepseek: {
		name: "DeepSeek",
		keyHelp: "Buat kunci di https://platform.deepseek.com/api_keys",
		async verify(key) {
			const res = await http(
				"https://api.deepseek.com/models",
				{ headers: { Authorization: `Bearer ${key}` } },
				"DeepSeek",
			);
			await expectOk(res, "DeepSeek");
			const body = await res.json().catch(() => ({}));
			return `${body.data?.length ?? 0} model tersedia`;
		},
	},
	glm: {
		name: "GLM (Z.ai)",
		keyHelp: "Buat kunci di https://z.ai/manage-apikey/apikey-list",
		async verify(key) {
			const headers = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
			const models = await http("https://api.z.ai/api/paas/v4/models", { headers }, "Z.ai");
			if (models.ok) {
				const body = await models.json().catch(() => ({}));
				return `${body.data?.length ?? 0} model tersedia`;
			}
			if (models.status === 401 || models.status === 403) await expectOk(models, "Z.ai");
			// No model list on this endpoint: fall back to a one-token completion.
			const chat = await http(
				"https://api.z.ai/api/paas/v4/chat/completions",
				{
					method: "POST",
					headers,
					body: JSON.stringify({
						model: "glm-4.5-flash",
						max_tokens: 5,
						messages: [{ role: "user", content: PROMPT }],
					}),
				},
				"Z.ai",
			);
			await expectOk(chat, "Z.ai");
			return "Kunci diterima";
		},
	},
	elevenlabs: {
		name: "ElevenLabs",
		keyHelp: "Buat kunci di https://elevenlabs.io/app/settings/api-keys",
		async verify(key) {
			const headers = { "xi-api-key": key };
			const user = await http("https://api.elevenlabs.io/v1/user", { headers }, "ElevenLabs");
			if (user.ok) {
				const body = await user.json().catch(() => ({}));
				const sub = body.subscription;
				return sub
					? `Paket ${sub.tier}, ${sub.character_count}/${sub.character_limit} karakter terpakai`
					: "Kunci diterima";
			}
			// Restricted keys may lack user_read; any read that works proves the key.
			const models = await http("https://api.elevenlabs.io/v1/models", { headers }, "ElevenLabs");
			await expectOk(models, "ElevenLabs");
			return "Kunci diterima";
		},
	},
	tebar: {
		name: "Tebar",
		keyHelp: "Buat kunci di dashboard Tebar (menu Developer, akses read + write)",
		async verify(key) {
			const res = await http(
				"https://api.tebar.app/v1/me",
				{ headers: { Authorization: `Bearer ${key}` } },
				"Tebar",
			);
			await expectOk(res, "Tebar");
			return "Kunci diterima";
		},
	},
};

export const PROVIDERS = [...Object.keys(cliProviders), ...Object.keys(keyProviders)];

export const providerName = (id) => (cliProviders[id] ?? keyProviders[id])?.name ?? id;

export const methodOf = (id) => (cliProviders[id] ? "cli" : "key");

const disabled = (id) => (loadConfig().disabled ?? []).includes(id);

/** Status report for one provider: { provider, state, detail }. */
export async function status(id) {
	const cli = cliProviders[id];
	if (cli) {
		const signedIn = await cli.signedIn();
		if (signedIn === null)
			return { provider: id, state: "not_installed", detail: `Pasang dulu: ${cli.install}` };
		if (!signedIn)
			return { provider: id, state: "signed_out", detail: `Belum login di ${cli.bin} CLI.` };
		if (disabled(id))
			return { provider: id, state: "signed_out", detail: "Diputus dari Kreyator." };
		return { provider: id, state: "connected", detail: `Login ${cli.bin} CLI aktif.` };
	}
	const kp = keyProviders[id];
	if (!kp) return { provider: id, state: "error", detail: "Provider tidak dikenal." };
	return loadKeys()[id]
		? { provider: id, state: "connected", detail: "Kunci tersimpan di runner." }
		: { provider: id, state: "signed_out", detail: "Kunci belum disimpan di runner." };
}

export const statusAll = () => Promise.all(PROVIDERS.map(status));

/** Real round trip to the provider. Returns a short message; throws ProviderError. */
export async function test(id) {
	const cli = cliProviders[id];
	if (cli) {
		const st = await status(id);
		if (st.state === "not_installed") throw new ProviderError("NOT_INSTALLED", st.detail);
		if (st.state !== "connected") throw new ProviderError("SIGNED_OUT", st.detail);
		const reply = cliReply(await cli.test(), cli.name);
		return { message: `${cli.name} menjawab lewat CLI.`, reply };
	}
	const kp = keyProviders[id];
	if (!kp) throw new ProviderError("UNKNOWN_PROVIDER", "Provider tidak dikenal.");
	return { message: await kp.verify(needKey(id, kp.name)) };
}

/** Kreyator stops using the provider. Vendor CLI logins are left untouched. */
export function disconnect(id) {
	if (cliProviders[id]) setDisabled(id, true);
	else deleteKey(id);
}

/** Interactive connect from the terminal. `askSecret` reads a hidden line. */
export async function connect(id, askSecret) {
	const cli = cliProviders[id];
	if (cli) {
		let st = await status(id);
		if (st.state === "not_installed") {
			console.log(`${cli.name} CLI belum terpasang. Jalankan: ${cli.install}`);
			return false;
		}
		setDisabled(id, false);
		st = await status(id);
		if (st.state !== "connected") {
			console.log(`Membuka login ${cli.bin}...`);
			await cli.login();
			st = await status(id);
		}
		console.log(st.state === "connected" ? `${cli.name} terhubung.` : `Belum berhasil: ${st.detail}`);
		return st.state === "connected";
	}
	const kp = keyProviders[id];
	if (!kp) {
		console.log(`Provider tidak dikenal: ${id}. Pilihan: ${PROVIDERS.join(", ")}`);
		return false;
	}
	console.log(kp.keyHelp);
	const key = (await askSecret(`Tempel kunci ${kp.name} (tidak ditampilkan): `)).trim();
	if (!key) {
		console.log("Dibatalkan, tidak ada kunci.");
		return false;
	}
	try {
		const msg = await kp.verify(key);
		setKey(id, key);
		console.log(`${kp.name} terhubung. ${msg}`);
		return true;
	} catch (err) {
		console.log(`Kunci tidak disimpan: ${err.message}`);
		return false;
	}
}

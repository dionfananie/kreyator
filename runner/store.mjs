// Local state of the runner: pairing config, provider keys, disabled providers.
// Lives in ~/.config/kreyator-runner with owner-only permissions. Never sent to the server.
import { chmodSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const DIR = join(
	process.env.XDG_CONFIG_HOME || join(homedir(), ".config"),
	"kreyator-runner",
);
const CONFIG = join(DIR, "config.json");
const KEYS = join(DIR, "keys.json");

function ensureDir() {
	if (!existsSync(DIR)) mkdirSync(DIR, { recursive: true, mode: 0o700 });
	chmodSync(DIR, 0o700);
}

function readJson(path, fallback) {
	try {
		return JSON.parse(readFileSync(path, "utf8"));
	} catch {
		return fallback;
	}
}

function writeJson(path, value) {
	ensureDir();
	writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
	chmodSync(path, 0o600);
}

/** { url, runnerId, token, name, disabled: string[] } */
export const loadConfig = () => readJson(CONFIG, { disabled: [] });
export const saveConfig = (cfg) => writeJson(CONFIG, cfg);

export const loadKeys = () => readJson(KEYS, {});
export function setKey(provider, key) {
	const keys = loadKeys();
	keys[provider] = key;
	writeJson(KEYS, keys);
}
export function deleteKey(provider) {
	const keys = loadKeys();
	delete keys[provider];
	writeJson(KEYS, keys);
}

export function setDisabled(provider, disabled) {
	const cfg = loadConfig();
	const set = new Set(cfg.disabled ?? []);
	if (disabled) set.add(provider);
	else set.delete(provider);
	saveConfig({ ...cfg, disabled: [...set] });
}

/** Changes whenever config or keys change, so `start` can report at once. */
export function stamp() {
	return [CONFIG, KEYS]
		.map((p) => (existsSync(p) ? statSync(p).mtimeMs : 0))
		.join(":");
}

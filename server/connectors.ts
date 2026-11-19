// Connectors the runner can serve. Keep in sync with runner/providers.mjs.

export type ConnectorMethod = "cli" | "key";
export type ConnectorState =
	| "connected"
	| "not_installed"
	| "signed_out"
	| "error";

export const CONNECTORS = {
	claude: { method: "cli", kind: "llm" },
	chatgpt: { method: "cli", kind: "llm" },
	gemini: { method: "cli", kind: "llm" },
	deepseek: { method: "key", kind: "llm" },
	glm: { method: "key", kind: "llm" },
	elevenlabs: { method: "key", kind: "voice" },
	tebar: { method: "key", kind: "social" },
} as const satisfies Record<
	string,
	{ method: ConnectorMethod; kind: "llm" | "voice" | "social" }
>;

export type ConnectorId = keyof typeof CONNECTORS;

export const isConnectorId = (v: unknown): v is ConnectorId =>
	typeof v === "string" && Object.hasOwn(CONNECTORS, v);

export const CONNECTOR_STATES: readonly ConnectorState[] = [
	"connected",
	"not_installed",
	"signed_out",
	"error",
];

/** A runner counts as online if it called in within this window. */
export const RUNNER_ONLINE_MS = 15_000;

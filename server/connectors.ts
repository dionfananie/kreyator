// Connectors the server can serve. Keep ids in sync with app/features/settings/data.ts.
//
//   product:  one key owned by Kreyator, kept in a Worker secret. "Connect" only
//             switches the feature on for the user; usage counts against a quota.
//   user_key: the user's own key (Tebar posts to the user's own accounts),
//             stored encrypted and never sent back to the browser.

export type ConnectorMethod = "product" | "user_key";
export type ConnectorState = "connected" | "signed_out" | "error";

export const CONNECTORS = {
	claude: { method: "product", kind: "llm", secret: "ANTHROPIC_API_KEY" },
	chatgpt: { method: "product", kind: "llm", secret: "OPENAI_API_KEY" },
	gemini: { method: "product", kind: "llm", secret: "GEMINI_API_KEY" },
	deepseek: { method: "product", kind: "llm", secret: "DEEPSEEK_API_KEY" },
	glm: { method: "product", kind: "llm", secret: "ZAI_API_KEY" },
	// The user's own ElevenLabs account (OAuth, or an API key as fallback): voices and credits are theirs.
	elevenlabs: { method: "user_key", kind: "voice", secret: null },
	tebar: { method: "user_key", kind: "social", secret: null },
} as const satisfies Record<
	string,
	{ method: ConnectorMethod; kind: "llm" | "voice" | "social"; secret: string | null }
>;

export type ConnectorId = keyof typeof CONNECTORS;

export const isConnectorId = (v: unknown): v is ConnectorId =>
	typeof v === "string" && Object.hasOwn(CONNECTORS, v);

/** LLM connectors, in the order the pipeline falls back to them. */
export const LLM_CONNECTORS = (Object.keys(CONNECTORS) as ConnectorId[]).filter(
	(id) => CONNECTORS[id].kind === "llm",
);

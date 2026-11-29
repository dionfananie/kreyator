import { isConnectorId } from "../connectors";
import type { AppEnv } from "../env";
import { ApiError } from "../http";
import { llmProvider } from "../providers";
import { connectedLlms, keyFor } from "../repositories/connectors";

// AI providers sit behind one interface so the pipeline never depends on a vendor.
export interface AIProvider {
	generateText(input: { system: string; prompt: string }): Promise<string>;
}

/**
 * The AI for one user: their default LLM from Settings when it is connected,
 * else the first connected LLM the server has a key for. Throws
 * AI_NOT_CONFIGURED when there is none, before any job is created.
 */
export async function selectAIProvider(env: AppEnv, userId: string): Promise<AIProvider> {
	const available = await connectedLlms(env, userId);
	if (!available.length)
		throw new ApiError(
			503,
			"AI_NOT_CONFIGURED",
			"Belum ada LLM yang terhubung. Hubungkan satu di Settings.",
		);
	const row = await env.DB
		.prepare("select llm_prefs from user_settings where user_id = ?")
		.bind(userId)
		.first<{ llm_prefs: string }>();
	let preferred: unknown = null;
	try {
		preferred = (JSON.parse(row?.llm_prefs ?? "{}") as { default?: unknown }).default;
	} catch {
		// fall through to the first available
	}
	const id = isConnectorId(preferred) && available.includes(preferred) ? preferred : available[0];
	return llmProvider(id, await keyFor(env, userId, id), env);
}

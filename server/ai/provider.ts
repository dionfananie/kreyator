import { ApiError } from "../http";

// AI providers sit behind one interface so the pipeline never depends on a vendor.
export interface AIProvider {
	generateText(input: { system: string; prompt: string }): Promise<string>;
}

type AiEnv = {
	OPENROUTER_API_KEY?: string;
	AI_MODEL?: string;
};

const DEFAULT_MODEL = "anthropic/claude-sonnet-4.5";

export class OpenRouterProvider implements AIProvider {
	constructor(
		private readonly apiKey: string,
		private readonly model: string,
	) {}

	async generateText({ system, prompt }: { system: string; prompt: string }) {
		const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
			method: "POST",
			headers: {
				Authorization: `Bearer ${this.apiKey}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				model: this.model,
				messages: [
					{ role: "system", content: system },
					{ role: "user", content: prompt },
				],
			}),
		});
		if (res.status === 401 || res.status === 403)
			// A rejected product key is our fault, not the user's.
			throw new ApiError(502, "AI_KEY_REJECTED", "The AI provider rejected our key.", true);
		if (res.status === 429)
			throw new ApiError(429, "AI_RATE_LIMITED", "The AI provider is busy. Try again.", true);
		if (!res.ok)
			throw new ApiError(502, "AI_PROVIDER_ERROR", "The AI provider failed. Try again.", true);
		const data = (await res.json()) as {
			choices?: { message?: { content?: string } }[];
		};
		const text = data.choices?.[0]?.message?.content;
		if (!text)
			throw new ApiError(502, "AI_EMPTY_RESPONSE", "The AI provider returned nothing.", true);
		return text;
	}
}

export function getAIProvider(env: AiEnv): AIProvider {
	if (!env.OPENROUTER_API_KEY)
		throw new ApiError(
			503,
			"AI_NOT_CONFIGURED",
			"No AI provider is configured on the server yet.",
		);
	return new OpenRouterProvider(env.OPENROUTER_API_KEY, env.AI_MODEL || DEFAULT_MODEL);
}

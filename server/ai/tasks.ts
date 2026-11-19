import { z } from "zod";

import { ApiError } from "../http";
import type { AIProvider } from "./provider";

// Every AI answer is parsed and validated before it is stored or passed on.

const ideasSchema = z.object({
	ideas: z
		.array(z.object({ title: z.string().min(1).max(160), topic: z.string().max(400) }))
		.min(1),
});

const scriptSchema = z.object({
	hook: z.string().min(1).max(300),
	body: z.string().min(1).max(4000),
	cta: z.string().min(1).max(300),
});

const storyboardSchema = z.object({
	scenes: z
		.array(
			z.object({
				narration: z.string().min(1),
				onScreenText: z.string().default(""),
				visual: z.string().min(1),
				seconds: z.number().positive().max(60),
			}),
		)
		.min(1),
});

export type Idea = z.infer<typeof ideasSchema>["ideas"][number];
export type Script = z.infer<typeof scriptSchema>;
export type Storyboard = z.infer<typeof storyboardSchema>;

export interface ChannelBrief {
	name: string;
	description: string;
	platform: string;
	contentStyle: string;
}

const SYSTEM =
	"You write short-form vertical video content. Reply with one JSON object only, no markdown, no commentary. Write in the language of the channel brief.";

const brief = (c: ChannelBrief) =>
	`Channel: ${c.name}\nPlatform: ${c.platform}\nDescription: ${c.description}\nStyle: ${c.contentStyle}`;

function extractJson(text: string): unknown {
	const stripped = text
		.trim()
		.replace(/^```(?:json)?\s*/i, "")
		.replace(/```$/, "")
		.trim();
	try {
		return JSON.parse(stripped);
	} catch {
		const start = stripped.indexOf("{");
		const end = stripped.lastIndexOf("}");
		if (start >= 0 && end > start) return JSON.parse(stripped.slice(start, end + 1));
		throw new Error("not json");
	}
}

/** Asks once, and once more with the validation error if the answer is malformed. */
async function ask<T>(
	ai: AIProvider,
	schema: z.ZodType<T>,
	prompt: string,
): Promise<T> {
	let hint = "";
	for (let attempt = 0; attempt < 2; attempt++) {
		const text = await ai.generateText({ system: SYSTEM, prompt: prompt + hint });
		try {
			return schema.parse(extractJson(text));
		} catch (err) {
			hint = `\n\nYour previous answer was invalid (${
				err instanceof z.ZodError ? err.issues[0]?.message : "not valid JSON"
			}). Return valid JSON in the requested shape.`;
		}
	}
	throw new ApiError(502, "AI_BAD_OUTPUT", "The AI answer was not usable. Try again.", true);
}

export async function generateIdeas(
	ai: AIProvider,
	channel: ChannelBrief,
	count: number,
	seed?: string,
) {
	const { ideas } = await ask(
		ai,
		ideasSchema,
		`${brief(channel)}\n${seed ? `Theme: ${seed}\n` : ""}Give ${count} distinct video ideas.\nJSON shape: {"ideas":[{"title":"...","topic":"one-sentence angle"}]}`,
	);
	return ideas.slice(0, count);
}

export const generateScript = (
	ai: AIProvider,
	channel: ChannelBrief,
	idea: { title: string; topic: string },
	feedback?: string,
) =>
	ask(
		ai,
		scriptSchema,
		`${brief(channel)}\nVideo: ${idea.title}\nAngle: ${idea.topic}\n${feedback ? `Revise using this feedback: ${feedback}\n` : ""}Write the hook, the body (spoken narration), and a call to action.\nJSON shape: {"hook":"...","body":"...","cta":"..."}`,
	);

export const generateStoryboard = (
	ai: AIProvider,
	channel: ChannelBrief,
	script: Script,
) =>
	ask(
		ai,
		storyboardSchema,
		`${brief(channel)}\nHook: ${script.hook}\nBody: ${script.body}\nCTA: ${script.cta}\nSplit this into scenes for a vertical video.\nJSON shape: {"scenes":[{"narration":"...","onScreenText":"...","visual":"what the viewer sees","seconds":5}]}`,
	);

import { z } from "zod";

import { ApiError } from "../http";
import type { AIProvider } from "./provider";
import type { ResolvedTemplate } from "../templates";
import {
	CAPTION_RULES,
	EDITOR_SYSTEM,
	IDEA_RULES,
	SCRIPT_RULES,
	STORYBOARD_RULES,
	channelContext,
	styleContext,
	type ChannelKnowledge,
} from "./knowledge";

// Every AI answer is parsed and validated before it is stored or passed on.

const ideasSchema = z.object({
	ideas: z
		.array(
			z.object({
				title: z.string().min(1).max(160),
				topic: z.string().max(400),
				hook: z.string().max(300).default(""),
				keywords: z.array(z.string().max(40)).max(8).default([]),
				caption: z.string().max(600).default(""),
				durationSec: z.number().min(8).max(90).default(30),
			}),
		)
		.min(1)
		.max(60),
});

/** What the user typed on the Ideas screen. */
export interface IdeaBrief {
	topic: string;
	platform?: string;
	goal?: string;
	contextInstruction?: string;
	/** Video template picked on the Ideas screen. */
	template?: ResolvedTemplate | null;
}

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
	/** The creator's notes about the channel (Settings -> Channel & AI). */
	knowledge?: ChannelKnowledge;
}

const SYSTEM = EDITOR_SYSTEM;

const brief = (c: ChannelBrief) => channelContext(c);
const section = (s: string) => (s ? `${s}\n` : "");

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

const ideaBrief = (b: IdeaBrief) =>
	[
		`Topic: ${b.topic}`,
		b.platform ? `Target platform: ${b.platform}` : "",
		b.goal ? `Goal: ${b.goal}` : "",
		b.contextInstruction ? `Instructions from the creator: ${b.contextInstruction}` : "",
	]
		.filter(Boolean)
		.join("\n");

export async function generateIdeas(
	ai: AIProvider,
	channel: ChannelBrief,
	count: number,
	idea: IdeaBrief,
) {
	const { ideas } = await ask(
		ai,
		ideasSchema,
		`${brief(channel)}\n${section(styleContext(idea.template))}${IDEA_RULES}\n${ideaBrief(idea)}\nGive ${count} distinct short vertical video ideas, in Bahasa Indonesia unless the instructions ask for another language.\nJSON shape: {"ideas":[{"title":"...","topic":"one-sentence angle and why it works","hook":"the first spoken line","keywords":["3 to 5 keywords"],"caption":"post caption","durationSec":30}]}`,
	);
	return ideas.slice(0, count);
}

export const generateScript = (
	ai: AIProvider,
	channel: ChannelBrief,
	idea: { title: string; topic: string; hook?: string; durationSec?: number; contextInstruction?: string; template?: ResolvedTemplate | null },
	feedback?: string,
	current?: { hook: string; body: string; cta: string } | null,
) =>
	ask(
		ai,
		scriptSchema,
		`${brief(channel)}\n${section(styleContext(idea.template))}${SCRIPT_RULES}\nVideo: ${idea.title}\nAngle: ${idea.topic}\n${idea.hook ? `Planned hook: ${idea.hook}\n` : ""}${idea.durationSec ? `Target length: about ${idea.durationSec} seconds of narration\n` : ""}${idea.contextInstruction ? `Instructions from the creator: ${idea.contextInstruction}\n` : ""}${feedback && current ? `Current script:\nHook: ${current.hook}\nBody: ${current.body}\nCTA: ${current.cta}\n` : ""}${feedback ? `Revise using this feedback: ${feedback}\n` : ""}Write the hook, the body (spoken narration), and a call to action, in Bahasa Indonesia unless the instructions ask for another language.\nJSON shape: {"hook":"...","body":"...","cta":"..."}`,
	);

const captionSchema = z.object({
	caption: z.string().min(1).max(2000),
	hashtags: z.array(z.string().max(60)).max(15).default([]),
});
export type Caption = z.infer<typeof captionSchema>;

/** A post caption and hashtags for the finished video. `current` is replaced, not repeated. */
export async function generateCaption(
	ai: AIProvider,
	channel: ChannelBrief,
	video: { title: string; hook?: string; body?: string; cta?: string; current?: string; instruction?: string },
) {
	const out = await ask(
		ai,
		captionSchema,
		`${brief(channel)}\n${CAPTION_RULES}\nVideo: ${video.title}\n${video.hook ? `Hook: ${video.hook}\n` : ""}${video.body ? `Narration: ${video.body}\n` : ""}${video.cta ? `CTA: ${video.cta}\n` : ""}${video.current ? `Current caption (write a different one): ${video.current}\n` : ""}${video.instruction ? `Instructions from the creator: ${video.instruction}\n` : ""}Write a fresh post caption for this video: a scroll-stopping first line, one or two short lines of context, and a light call to action, in Bahasa Indonesia unless the instructions ask for another language. No hashtags inside the caption. Then 3 to 6 relevant hashtags.\nJSON shape: {"caption":"...","hashtags":["#tag"]}`,
	);
	return {
		caption: out.caption.trim(),
		hashtags: [...new Set(out.hashtags.map((h) => `#${h.replace(/^#+/, "").replace(/\s+/g, "")}`).filter((h) => h.length > 1))],
	};
}

export const generateStoryboard = (
	ai: AIProvider,
	channel: ChannelBrief,
	script: Script,
	opts: { template?: ResolvedTemplate | null } = {},
) =>
	ask(
		ai,
		storyboardSchema,
		`${brief(channel)}\n${section(styleContext(opts.template))}${STORYBOARD_RULES}\nHook: ${script.hook}\nBody: ${script.body}\nCTA: ${script.cta}\nSplit this into scenes for a vertical video.\nJSON shape: {"scenes":[{"narration":"...","onScreenText":"...","visual":"what the viewer sees","seconds":5}]}`,
	);

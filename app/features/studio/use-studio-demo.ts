import { useCallback, useEffect, useRef, useState } from "react";

import {
	CONTEXT_INSTRUCTION_PRESETS,
	ELEVENLABS_DEFAULT_VOICES,
	INITIAL_BATCH_ITEMS,
	INITIAL_SCENES,
	TRENDING_BEATS,
	VIDEO_STYLE_TEMPLATES,
	VO_STYLE_TEMPLATES,
	createDefaultPublishSettings,
} from "./presets";
import type {
	BatchActionKind,
	ContentGoal,
	ContentItem,
	ContentItemStatus,
	GeneratedIdea,
	PlatformTarget,
	PublishKit,
	PublishSettings,
	StylePreviewRequest,
} from "./types";

// In-memory stand-in for the future API. Every "run" below only advances
// sample rows on a timer; nothing is saved, rendered, or published.

const STEP_MS = 700;

const STAGE_ORDER: ContentItemStatus[] = [
	"queued",
	"storyboard_ready",
	"voiceover_ready",
	"rendered",
];

const STAGE_LABEL: Record<string, string> = {
	storyboard_ready: "Building storyboard",
	voiceover_ready: "Generating voiceover",
	rendered: "Rendering MP4",
	scheduled: "Scheduling",
	published: "Publishing",
};

const IDEA_ANGLES = [
	{
		title: "The one mistake in {topic}",
		hook: "Most people get {topic} wrong in the first ten seconds.",
	},
	{
		title: "{topic} in 15 seconds",
		hook: "Here is {topic} without the filler.",
	},
	{
		title: "What nobody tells you about {topic}",
		hook: "Nobody warned me about this part of {topic}.",
	},
	{
		title: "Before and after: {topic}",
		hook: "This is what changed after one week of {topic}.",
	},
	{
		title: "Three myths about {topic}",
		hook: "Three things you believe about {topic} that are not true.",
	},
	{
		title: "Behind the scenes of {topic}",
		hook: "This is what {topic} looks like when nobody is watching.",
	},
	{
		title: "{topic} on a budget",
		hook: "You do not need much money to do {topic} well.",
	},
	{
		title: "Beginner versus expert: {topic}",
		hook: "Watch how an expert handles {topic} differently.",
	},
	{
		title: "The {topic} checklist",
		hook: "Save this before your next attempt at {topic}.",
	},
	{
		title: "Why {topic} fails",
		hook: "If {topic} keeps failing for you, check this first.",
	},
	{
		title: "{topic}: the fast route",
		hook: "The shortcut into {topic} that I wish I had earlier.",
	},
	{
		title: "Reacting to bad {topic} advice",
		hook: "I tried the most popular {topic} advice so you do not have to.",
	},
] as const;

const STYLE_IDS = VIDEO_STYLE_TEMPLATES.map((s) => s.id);
const BEAT_IDS = TRENDING_BEATS.map((b) => b.id);

function wait(ms: number) {
	return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function applyStage(item: ContentItem, stage: ContentItemStatus): ContentItem {
	if (stage === "storyboard_ready") {
		const scenes = item.scenes.length > 0 ? item.scenes : INITIAL_SCENES;
		return {
			...item,
			status: stage,
			errorMessage: undefined,
			scenes,
			voiceoverScript: scenes.map((s) => s.narrationLine).join(" "),
		};
	}
	if (stage === "rendered") {
		return {
			...item,
			status: stage,
			errorMessage: undefined,
			renderedMp4: {
				exportId: `sample-${item.id}`,
				mp4Url: "",
				absoluteMp4Url: "",
				sizeBytes: 0,
				durationSec: item.targetDurationSec,
				resolution: "1080p",
				createdAt: "",
			},
		};
	}
	return { ...item, status: stage, errorMessage: undefined };
}

function ideaToItem(
	idea: GeneratedIdea,
	platform: PlatformTarget,
	goal: ContentGoal,
	contextInstruction: string,
	voStyleId: string,
): ContentItem {
	const vo =
		VO_STYLE_TEMPLATES.find((v) => v.id === voStyleId) ?? VO_STYLE_TEMPLATES[0];
	return {
		id: `item-${crypto.randomUUID()}`,
		title: idea.title,
		hookLine: idea.hookLine,
		angleRationale: idea.angleRationale,
		platform,
		goal,
		contextInstruction,
		styleId: idea.recommendedStyleId,
		voStyleId: vo.id,
		beatId: idea.recommendedBeatId,
		targetDurationSec: idea.targetDurationSec,
		status: "queued",
		approved: false,
		scenes: [],
		audioTrack: null,
		voiceover: null,
		voiceoverScript: "",
		voiceName: vo.elevenLabsVoiceName,
		elevenLabsVoiceId: vo.elevenLabsVoiceId,
		voiceStylePrompt: vo.stylePrompt,
		publishKit: {
			captionCopy: idea.captionPreview,
			hashtags: idea.suggestedKeywords.map((k) => `#${k.replace(/\s+/g, "")}`),
			pinnedComment: "",
			coverTitle: idea.title.toUpperCase(),
			contextAlignmentNotes: [],
		},
		publishSettings: createDefaultPublishSettings(platform),
		renderedMp4: null,
	};
}

export function useStudioDemo() {
	const [items, setItems] = useState<ContentItem[]>(INITIAL_BATCH_ITEMS);
	const [runningBatch, setRunningBatch] = useState<BatchActionKind>(null);
	const [batchProgressText, setBatchProgressText] = useState<string | null>(
		null,
	);
	const [automatingItemId, setAutomatingItemId] = useState<string | null>(null);
	const [automatingStepText, setAutomatingStepText] = useState<string | null>(
		null,
	);
	const [renderResolution, setRenderResolution] = useState<"720p" | "1080p">(
		"1080p",
	);
	const [defaultVoStyleId, setDefaultVoStyleId] = useState(
		VO_STYLE_TEMPLATES[0].id,
	);

	const [topic, setTopic] = useState("");
	const [platform, setPlatform] = useState<PlatformTarget>("both");
	const [goal, setGoal] = useState<ContentGoal>("viral-reach");
	const [contextInstruction, setContextInstruction] = useState(
		CONTEXT_INSTRUCTION_PRESETS[0].value,
	);
	const [selectedStyleId, setSelectedStyleId] = useState(
		VIDEO_STYLE_TEMPLATES[0].id,
	);
	const [selectedVoStyleId, setSelectedVoStyleId] = useState(
		VO_STYLE_TEMPLATES[0].id,
	);
	const [ideaBatchCount, setIdeaBatchCount] = useState(10);
	const [ideas, setIdeas] = useState<GeneratedIdea[]>([]);
	const [isGeneratingIdeas, setIsGeneratingIdeas] = useState(false);
	const [ideasError, setIdeasError] = useState<string | null>(null);

	const [previewRequest, setPreviewRequest] =
		useState<StylePreviewRequest | null>(null);

	const runToken = useRef(0);
	const ideaTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

	useEffect(
		() => () => {
			runToken.current += 1;
			if (ideaTimer.current) clearTimeout(ideaTimer.current);
		},
		[],
	);

	const patchItem = useCallback(
		(id: string, patch: (item: ContentItem) => ContentItem) => {
			setItems((prev) => prev.map((i) => (i.id === id ? patch(i) : i)));
		},
		[],
	);

	const finishRun = useCallback(() => {
		setRunningBatch(null);
		setBatchProgressText(null);
		setAutomatingItemId(null);
		setAutomatingStepText(null);
	}, []);

	const stopBatch = useCallback(() => {
		runToken.current += 1;
		finishRun();
	}, [finishRun]);

	const runStages = useCallback(
		async (
			itemIds: string[],
			targets: ContentItemStatus[],
			kind: Exclude<BatchActionKind, null>,
			perItem: boolean,
		) => {
			const token = ++runToken.current;
			const alive = () => runToken.current === token;
			setRunningBatch(kind);
			for (let n = 0; n < itemIds.length; n += 1) {
				const id = itemIds[n];
				if (perItem) setAutomatingItemId(id);
				for (const stage of targets) {
					const label = STAGE_LABEL[stage] ?? "Working";
					const text = `${label} (${n + 1} of ${itemIds.length})`;
					if (perItem) setAutomatingStepText(text);
					else setBatchProgressText(text);
					await wait(STEP_MS);
					if (!alive()) return;
					patchItem(id, (item) => {
						if (stage === "scheduled" || stage === "published") {
							const next =
								item.publishSettings.publishMode === "now"
									? "published"
									: "scheduled";
							return { ...item, status: next };
						}
						const have = STAGE_ORDER.indexOf(item.status);
						const want = STAGE_ORDER.indexOf(stage);
						return want > have ? applyStage(item, stage) : item;
					});
				}
			}
			if (alive()) finishRun();
		},
		[finishRun, patchItem],
	);

	const startBulkAutomation = useCallback(
		(ids: string[]) => {
			void runStages(
				ids,
				["storyboard_ready", "voiceover_ready", "rendered"],
				"automation",
				true,
			);
		},
		[runStages],
	);

	const startItemAutomation = useCallback(
		(id: string) => {
			patchItem(id, (item) =>
				item.status === "rendered" ||
				item.status === "published" ||
				item.status === "scheduled" ||
				item.status === "error"
					? {
							...item,
							status: "queued",
							renderedMp4: null,
							errorMessage: undefined,
						}
					: item,
			);
			startBulkAutomation([id]);
		},
		[patchItem, startBulkAutomation],
	);

	const toggleApprove = useCallback(
		(id: string) => patchItem(id, (i) => ({ ...i, approved: !i.approved })),
		[patchItem],
	);

	const removeItem = useCallback((id: string) => {
		setItems((prev) => prev.filter((i) => i.id !== id));
	}, []);

	const changeItemVoStyle = useCallback(
		(
			itemId: string,
			voStyleId: string,
			voiceId?: string,
			voiceName?: string,
		) => {
			const vo = VO_STYLE_TEMPLATES.find((v) => v.id === voStyleId);
			if (!vo) return;
			patchItem(itemId, (i) => ({
				...i,
				voStyleId,
				elevenLabsVoiceId: voiceId || vo.elevenLabsVoiceId,
				voiceName: voiceName || vo.elevenLabsVoiceName,
				voiceStylePrompt: vo.stylePrompt,
			}));
		},
		[patchItem],
	);

	const changeItemStyle = useCallback(
		(itemId: string, styleId: string) =>
			patchItem(itemId, (i) => ({ ...i, styleId })),
		[patchItem],
	);

	const applyBulkStyles = useCallback(
		(
			itemIds: string[],
			styleId: string | null,
			voStyleId: string | null,
			voiceId?: string,
			voiceName?: string,
		) => {
			for (const id of itemIds) {
				if (styleId) changeItemStyle(id, styleId);
				if (voStyleId) changeItemVoStyle(id, voStyleId, voiceId, voiceName);
			}
		},
		[changeItemStyle, changeItemVoStyle],
	);

	const updatePublishSettings = useCallback(
		(itemId: string, patch: Partial<PublishSettings>) =>
			patchItem(itemId, (i) => ({
				...i,
				publishSettings: { ...i.publishSettings, ...patch },
			})),
		[patchItem],
	);

	const applyBulkPublishSettings = useCallback(
		(itemIds: string[], patch: Partial<PublishSettings>) => {
			for (const id of itemIds) updatePublishSettings(id, patch);
		},
		[updatePublishSettings],
	);

	const updatePublishKit = useCallback(
		(itemId: string, patch: Partial<PublishKit>) =>
			patchItem(itemId, (i) => ({
				...i,
				publishKit: { ...i.publishKit, ...patch },
			})),
		[patchItem],
	);

	const publishItem = useCallback(
		(id: string) =>
			patchItem(id, (i) => ({
				...i,
				approved: true,
				status: "published",
				publishSettings: { ...i.publishSettings, publishMode: "now" },
			})),
		[patchItem],
	);

	const publishItems = useCallback((ids: string[]) => {
		setItems((prev) =>
			prev.map((i) =>
				ids.includes(i.id)
					? {
							...i,
							approved: true,
							status: "published" as const,
							publishSettings: { ...i.publishSettings, publishMode: "now" as const },
						}
					: i,
			),
		);
	}, []);

	const schedulePublish = useCallback(
		(id: string, iso: string) =>
			patchItem(id, (i) => ({
				...i,
				approved: true,
				status: "scheduled",
				publishSettings: {
					...i.publishSettings,
					publishMode: "schedule",
					scheduledAt: iso,
				},
			})),
		[patchItem],
	);

	const schedulePublishItems = useCallback((ids: string[], iso: string) => {
		setItems((prev) =>
			prev.map((i) =>
				ids.includes(i.id)
					? {
							...i,
							approved: true,
							status: "scheduled" as const,
							publishSettings: {
								...i.publishSettings,
								publishMode: "schedule" as const,
								scheduledAt: iso,
							},
						}
					: i,
			),
		);
	}, []);

	const changeDefaultVoStyle = useCallback((voStyleId: string) => {
		setDefaultVoStyleId(voStyleId);
	}, []);

	const generateIdeas = useCallback(() => {
		const clean = topic.trim();
		if (clean.length < 3) {
			setIdeasError("Enter a topic of at least 3 characters.");
			return;
		}
		setIdeasError(null);
		setIsGeneratingIdeas(true);
		ideaTimer.current = setTimeout(() => {
			const batch: GeneratedIdea[] = Array.from(
				{ length: ideaBatchCount },
				(_, i) => {
					const angle = IDEA_ANGLES[i % IDEA_ANGLES.length];
					const take = Math.floor(i / IDEA_ANGLES.length);
					const fill = (s: string) => s.replaceAll("{topic}", clean);
					return {
						id: `idea-${crypto.randomUUID()}`,
						title:
							take > 0
								? `${fill(angle.title)} (take ${take + 1})`
								: fill(angle.title),
						hookLine: fill(angle.hook),
						angleRationale: `Sample angle ${i + 1}: opens with a direct claim about ${clean}, then proves it in the next scene.`,
						recommendedStyleId: STYLE_IDS[i % STYLE_IDS.length],
						recommendedBeatId: BEAT_IDS[i % BEAT_IDS.length],
						targetDurationSec: 12 + (i % 4) * 2,
						suggestedKeywords: [clean.split(/\s+/)[0], "shorts"],
						captionPreview: fill(angle.hook),
					};
				},
			);
			setIdeas(batch);
			setIsGeneratingIdeas(false);
		}, 900);
	}, [ideaBatchCount, topic]);

	const applyDefaults = useCallback(
		(styleId: string, voStyleId: string | null, platforms: string[]) => {
			setSelectedStyleId(styleId);
			if (voStyleId) {
				setSelectedVoStyleId(voStyleId);
				setDefaultVoStyleId(voStyleId);
			}
			const tiktok = platforms.includes("tiktok");
			const reels = platforms.includes("ig");
			if (tiktok || reels)
				setPlatform(tiktok && reels ? "both" : tiktok ? "tiktok" : "reels");
		},
		[],
	);

	const queueSelectedIdeas = useCallback(
		(selected: GeneratedIdea[]) => {
			const added = selected.map((idea) =>
				ideaToItem(idea, platform, goal, contextInstruction, selectedVoStyleId),
			);
			setItems((prev) => [...prev, ...added]);
			setIdeas((prev) =>
				prev.filter((i) => !selected.some((s) => s.id === i.id)),
			);
		},
		[contextInstruction, goal, platform, selectedVoStyleId],
	);

	return {
		items,
		runningBatch,
		batchProgressText,
		automatingItemId,
		automatingStepText,
		renderResolution,
		defaultVoStyleId,
		elevenLabsVoices: ELEVENLABS_DEFAULT_VOICES,
		topic,
		platform,
		goal,
		contextInstruction,
		selectedStyleId,
		selectedVoStyleId,
		ideaBatchCount,
		ideas,
		isGeneratingIdeas,
		ideasError,
		previewRequest,
		onResolutionChange: setRenderResolution,
		onDefaultVoStyleChange: changeDefaultVoStyle,
		onToggleApprove: toggleApprove,
		onRemoveItem: removeItem,
		onChangeItemStyle: changeItemStyle,
		onChangeItemVoStyle: changeItemVoStyle,
		onApplyBulkStyles: applyBulkStyles,
		onUpdatePublishSettings: updatePublishSettings,
		onApplyBulkPublishSettings: applyBulkPublishSettings,
		onUpdatePublishKit: updatePublishKit,
		onPublishItem: publishItem,
		onPublishItems: publishItems,
		onSchedulePublish: schedulePublish,
		onSchedulePublishItems: schedulePublishItems,
		onStartItemAutomation: startItemAutomation,
		onStartBulkAutomation: startBulkAutomation,
		onStopBatch: stopBatch,
		onTopicChange: setTopic,
		onPlatformChange: setPlatform,
		onGoalChange: setGoal,
		onContextInstructionChange: setContextInstruction,
		onStyleSelect: setSelectedStyleId,
		onVoStyleSelect: setSelectedVoStyleId,
		onIdeaBatchCountChange: setIdeaBatchCount,
		onGenerateIdeas: generateIdeas,
		onQueueSelectedIdeas: queueSelectedIdeas,
		onApplyDefaults: applyDefaults,
		onOpenPreview: setPreviewRequest,
		onClosePreview: () => setPreviewRequest(null),
	};
}

export type StudioDemo = ReturnType<typeof useStudioDemo>;

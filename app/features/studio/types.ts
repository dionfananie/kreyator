export type PlatformTarget = "tiktok" | "reels" | "both";

export type ContentGoal =
	"viral-reach" | "product-drop" | "education" | "brand-story";

export type ContentItemStatus =
	| "queued"
	/** A script exists and waits for (or has) the user's approval. */
	| "script_review"
	| "storyboard_ready"
	| "voiceover_ready"
	| "rendered"
	| "scheduled"
	| "published"
	| "error";

export type BatchActionKind =
	null | "storyboards" | "voiceovers" | "render" | "publish" | "automation";

export type CameraMotion =
	"zoom-in" | "zoom-out" | "pan-left" | "pan-right" | "zoom-punch" | "static";

export type TransitionType =
	| "dissolve"
	| "whip-left"
	| "whip-right"
	| "zoom-burst"
	| "slide-up"
	| "film-flash"
	| "glitch-slice";

export type ColorGrade =
	"clean" | "cinema-warm" | "teal-amber" | "monochrome" | "vivid-pop";

export type CaptionStyle =
	"bold-impact" | "minimal-editorial" | "kinetic-highlight" | "outline-pop";

export type CaptionPosition = "upper" | "center" | "lower";

export type CaptionAnimation = "pop" | "slide-up" | "type-reveal" | "fade";

export type AssetCategory =
	"product" | "coffee" | "streetwear" | "desk" | "travel" | "fitness";

export interface SceneTransition {
	type: TransitionType;
	durationSec: number;
}

export interface SceneCaption {
	text: string;
	subtext: string;
	style: CaptionStyle;
	position: CaptionPosition;
	animation: CaptionAnimation;
}

export interface SceneClip {
	id: string;
	title: string;
	visualPrompt: string;
	narrationLine: string;
	hookBadge: string;
	durationSec: number;
	mediaType: "image" | "video" | "gradient";
	mediaUrl: string;
	assetCategory: AssetCategory;
	cameraMotion: CameraMotion;
	colorGrade: ColorGrade;
	transitionOut: SceneTransition;
	caption: SceneCaption;
	accentColor: string;
}

/** Render look a template builds on (server/render/piece.ts). */
export type TemplateLook = "biografi" | "vox" | "whiteboard";

export interface VideoStyleTemplate {
	id: string;
	name: string;
	tagline: string;
	/** Longer description shown in the template list. */
	description?: string;
	look: TemplateLook;
	/** Instructions the AI follows for this template (from the skill). */
	skill: string;
	source: "builtin" | "upload" | "github";
	sourceUrl?: string | null;
	/** A real video made with this template. */
	exampleVideoUrl?: string | null;
	pacingLabel: string;
	avgSceneDurationSec: number;
	defaultTransition: TransitionType;
	secondaryTransition: TransitionType;
	transitionDurationSec: number;
	defaultCaptionStyle: CaptionStyle;
	defaultCaptionPosition: CaptionPosition;
	defaultCaptionAnimation: CaptionAnimation;
	defaultColorGrade: ColorGrade;
	defaultCameraMotion: CameraMotion;
	recommendedBeatId: string;
	previewImageUrl: string;
	aiPromptDirective: string;
}

export interface GeneratedIdea {
	id: string;
	title: string;
	hookLine: string;
	angleRationale: string;
	recommendedStyleId: string;
	recommendedBeatId: string;
	targetDurationSec: number;
	suggestedKeywords: string[];
	captionPreview: string;
}

export interface PublishKit {
	captionCopy: string;
	hashtags: string[];
	pinnedComment: string;
	coverTitle: string;
	coverImageUrl?: string;
	contextAlignmentNotes: string[];
}

export interface PublishSettings {
	channels: {
		tiktok: boolean;
		instagram: boolean;
		youtube: boolean;
	};
	aiLabelEnabled: boolean;
	aiLabelChannels: {
		tiktok: boolean;
		instagram: boolean;
		youtube: boolean;
	};
	youtubeNotForKids: boolean;
	publishMode: "now" | "schedule";
	scheduledAt: string;
}

export interface TrendingBeat {
	id: string;
	title: string;
	genre: string;
	bpm: number;
	mood: string;
	durationSec: number;
	accentHex: string;
}

export interface AudioTrackState {
	id: string;
	title: string;
	genre: string;
	bpm: number;
	sourceType: "builtin" | "upload";
	durationSec: number;
	startOffsetSec: number;
	volume: number;
	waveformPeaks: number[];
	audioBuffer: AudioBuffer | null;
}

export interface VoiceoverTrackState {
	provider: "gemini-tts" | "elevenlabs" | "upload";
	voiceName: string;
	stylePrompt: string;
	scriptText: string;
	durationSec: number;
	volume: number;
	audioUrl: string;
	audioBuffer: AudioBuffer | null;
}

export interface RenderedMp4State {
	exportId: string;
	mp4Url: string;
	absoluteMp4Url: string;
	sizeBytes: number;
	durationSec: number;
	resolution: "720p" | "1080p";
	createdAt: string;
}

export interface IntegrationStatus {
	appUrl: string;
	elevenlabsConfigured: boolean;
	tiktokConfigured: boolean;
	tiktokConnected: boolean;
	tiktokCallbackUrl: string;
	instagramConfigured: boolean;
	instagramConnected: boolean;
	instagramCallbackUrl: string;
}

export interface StockMediaItem {
	id: string;
	label: string;
	category: AssetCategory;
	url: string;
}

export interface ElevenLabsVoice {
	voiceId: string;
	name: string;
	tone: string;
	category: string;
	description?: string;
	previewUrl?: string;
	/** ElevenLabs marks this voice as Indonesian. */
	indonesian?: boolean;
	/** The user's own voice (cloned, generated). */
	own?: boolean;
}

export interface VoStyleTemplate {
	id: string;
	name: string;
	toneLabel: string;
	stylePrompt: string;
	/** ElevenLabs voice_settings for this delivery. */
	voiceSettings: {
		stability: number;
		similarity_boost: number;
		style: number;
		speed: number;
		use_speaker_boost: boolean;
	};
}

export interface ContentItem {
	id: string;
	title: string;
	hookLine: string;
	angleRationale: string;
	platform: PlatformTarget;
	goal: ContentGoal;
	contextInstruction: string;
	styleId: string;
	voStyleId: string;
	beatId: string;
	targetDurationSec: number;
	status: ContentItemStatus;
	approved: boolean;
	errorMessage?: string;
	scenes: SceneClip[];
	audioTrack: AudioTrackState | null;
	voiceover: VoiceoverTrackState | null;
	voiceoverScript: string;
	voiceName: string;
	elevenLabsVoiceId: string;
	voiceStylePrompt: string;
	publishKit: PublishKit;
	publishSettings: PublishSettings;
	renderedMp4: RenderedMp4State | null;
	scheduledJobId?: string;
	publishResult?: string;
	/** Latest script from the server, once one was generated. */
	script?: { hook: string; body: string; cta: string; approved: boolean; version: number } | null;
	/** What the server is doing for this item right now, if anything. */
	activeStep?: string | null;
	/** True once the script is approved; the storyboard can run. */
	scriptApproved?: boolean;
	/** Why an automated run stopped (waiting for approval, publish not set up...). */
	automationNote?: string | null;
	/** True while the item keeps going on its own after each step. */
	autoRun?: boolean;
	/** Latest publish through Tebar, with per-account results. */
	publication?: import("../../../server/publication-view").PublicationView | null;
	/** Kind of the job queued or running for this item (script, voice, render...). */
	activeKind?: string | null;
	/** Voice over takes, newest first. */
	voiceTakes?: VoiceTake[];
	/** The take the next render uses. */
	selectedVoiceTakeId?: string | null;
	/** The take muxed into the current video, if any. */
	videoVoiceTakeId?: string | null;
	/** Cover frame picked from the rendered video, in seconds. */
	coverTimeSec?: number | null;
}

export interface VoiceTake {
	id: string;
	url: string;
	voiceName: string | null;
	voStyleId: string | null;
	durationSec: number;
	createdAt: number;
}

export interface StylePreviewRequest {
	tab: "video" | "vo";
	styleId: string;
	voStyleId: string;
	elevenLabsVoiceId?: string;
	sampleHookText?: string;
	targetTitle?: string;
	applyButtonLabel?: string;
	onApplyStyle: (styleId: string) => void;
	onApplyVoStyle: (
		voStyleId: string,
		elevenLabsVoiceId?: string,
		elevenLabsVoiceName?: string,
	) => void;
}

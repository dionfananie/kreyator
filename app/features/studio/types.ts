export type PlatformTarget = "tiktok" | "reels" | "both";

export type ContentGoal =
	"viral-reach" | "product-drop" | "education" | "brand-story";

export type ContentItemStatus =
	| "queued"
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

export interface VideoStyleTemplate {
	id: string;
	name: string;
	tagline: string;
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
}

export interface VoStyleTemplate {
	id: string;
	name: string;
	voiceName: string;
	elevenLabsVoiceId: string;
	elevenLabsVoiceName: string;
	toneLabel: string;
	stylePrompt: string;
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

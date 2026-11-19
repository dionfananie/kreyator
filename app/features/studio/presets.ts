import type {
	AssetCategory,
	ContentItem,
	ElevenLabsVoice,
	PlatformTarget,
	PublishKit,
	PublishSettings,
	SceneClip,
	StockMediaItem,
	TrendingBeat,
	VideoStyleTemplate,
	VoStyleTemplate,
} from "./types";

export const STOCK_MEDIA_LIBRARY: StockMediaItem[] = [
	{
		id: "media-product",
		label: "Product Drop Pedestal",
		category: "product",
		url: "/images/scene-product-drop.jpg",
	},
	{
		id: "media-coffee",
		label: "Morning Pour-Over Cafe",
		category: "coffee",
		url: "/images/scene-coffee-ritual.jpg",
	},
	{
		id: "media-streetwear",
		label: "Tokyo Twilight Lookbook",
		category: "streetwear",
		url: "/images/scene-streetwear-lookbook.jpg",
	},
	{
		id: "media-desk",
		label: "Night Creator Studio",
		category: "desk",
		url: "/images/scene-creator-desk.jpg",
	},
	{
		id: "media-travel",
		label: "Coastal Cliff Golden Hour",
		category: "travel",
		url: "/images/scene-travel-cinema.jpg",
	},
	{
		id: "media-fitness",
		label: "Track Sprint Spotlight",
		category: "fitness",
		url: "/images/scene-fitness-energy.jpg",
	},
];

export function getMediaUrlForCategory(category: AssetCategory): string {
	const match = STOCK_MEDIA_LIBRARY.find((item) => item.category === category);
	return match ? match.url : STOCK_MEDIA_LIBRARY[0].url;
}

export const VIDEO_STYLE_TEMPLATES: VideoStyleTemplate[] = [
	{
		id: "fast-drop",
		name: "Fast-Cut Product Drop",
		tagline:
			"Punchy kinetic hooks with whip pans and zoom bursts built for conversions.",
		pacingLabel: "Snappy · 2.1s/scene",
		avgSceneDurationSec: 2.1,
		defaultTransition: "whip-left",
		secondaryTransition: "zoom-burst",
		transitionDurationSec: 0.35,
		defaultCaptionStyle: "bold-impact",
		defaultCaptionPosition: "upper",
		defaultCaptionAnimation: "pop",
		defaultColorGrade: "vivid-pop",
		defaultCameraMotion: "zoom-punch",
		recommendedBeatId: "beat-phonk",
		previewImageUrl: "/images/scene-product-drop.jpg",
		aiPromptDirective:
			"Use ultra-punchy 3-to-5 word hooks, rhythmic whip-pan and zoom-burst transitions, crisp spoken narration lines, and an urgent launch CTA.",
	},
	{
		id: "pov-story",
		name: "Cinematic POV Story",
		tagline:
			"Warm 35mm visual storytelling with film flashes and unhurried pacing.",
		pacingLabel: "Cinematic · 3.8s/scene",
		avgSceneDurationSec: 3.8,
		defaultTransition: "dissolve",
		secondaryTransition: "film-flash",
		transitionDurationSec: 0.55,
		defaultCaptionStyle: "minimal-editorial",
		defaultCaptionPosition: "lower",
		defaultCaptionAnimation: "fade",
		defaultColorGrade: "cinema-warm",
		defaultCameraMotion: "zoom-in",
		recommendedBeatId: "beat-lofi",
		previewImageUrl: "/images/scene-travel-cinema.jpg",
		aiPromptDirective:
			"Craft an atmospheric first-person narrative arc with sensory voiceover lines, concise subtitles in lower safe zone, and warm golden-hour dissolves.",
	},
	{
		id: "kinetic-explainer",
		name: "Kinetic Hook Explainer",
		tagline:
			"Structured problem-to-solution beats with center-stage highlight captions.",
		pacingLabel: "Balanced · 2.8s/scene",
		avgSceneDurationSec: 2.8,
		defaultTransition: "slide-up",
		secondaryTransition: "whip-right",
		transitionDurationSec: 0.4,
		defaultCaptionStyle: "kinetic-highlight",
		defaultCaptionPosition: "center",
		defaultCaptionAnimation: "slide-up",
		defaultColorGrade: "teal-amber",
		defaultCameraMotion: "pan-left",
		recommendedBeatId: "beat-house",
		previewImageUrl: "/images/scene-creator-desk.jpg",
		aiPromptDirective:
			"Open with a contrarian 2-second hook, deliver 3 crisp actionable voiceover takeaways across middle scenes, and close with a save/comment loop trigger.",
	},
	{
		id: "lookbook-editorial",
		name: "Streetwear Lookbook",
		tagline:
			"High-contrast urban editorial rhythm with glitch slices and bold outlines.",
		pacingLabel: "Rhythmic · 2.4s/scene",
		avgSceneDurationSec: 2.4,
		defaultTransition: "glitch-slice",
		secondaryTransition: "film-flash",
		transitionDurationSec: 0.35,
		defaultCaptionStyle: "outline-pop",
		defaultCaptionPosition: "upper",
		defaultCaptionAnimation: "type-reveal",
		defaultColorGrade: "monochrome",
		defaultCameraMotion: "pan-right",
		recommendedBeatId: "beat-drill",
		previewImageUrl: "/images/scene-streetwear-lookbook.jpg",
		aiPromptDirective:
			"Emphasize silhouette, texture, and urban movement with minimalist editorial labels, sharp glitch cuts, and high-fashion authority.",
	},
	{
		id: "ritual-aesthetic",
		name: "Morning Ritual Aesthetic",
		tagline:
			"Calm lifestyle montage tuned to warm acoustics and gentle dissolves.",
		pacingLabel: "Calm · 3.4s/scene",
		avgSceneDurationSec: 3.4,
		defaultTransition: "dissolve",
		secondaryTransition: "slide-up",
		transitionDurationSec: 0.5,
		defaultCaptionStyle: "minimal-editorial",
		defaultCaptionPosition: "center",
		defaultCaptionAnimation: "fade",
		defaultColorGrade: "cinema-warm",
		defaultCameraMotion: "zoom-out",
		recommendedBeatId: "beat-amapiano",
		previewImageUrl: "/images/scene-coffee-ritual.jpg",
		aiPromptDirective:
			"Focus on tactile morning routines, grounded mindfulness cues, serene lowercase captions, and calm voiceover pacing.",
	},
	{
		id: "hyper-energy",
		name: "Hyper-Retention Montage",
		tagline: "Rapid dopamine cuts synced to high-BPM synth drops.",
		pacingLabel: "Rapid · 1.8s/scene",
		avgSceneDurationSec: 1.8,
		defaultTransition: "zoom-burst",
		secondaryTransition: "whip-left",
		transitionDurationSec: 0.28,
		defaultCaptionStyle: "bold-impact",
		defaultCaptionPosition: "center",
		defaultCaptionAnimation: "pop",
		defaultColorGrade: "vivid-pop",
		defaultCameraMotion: "zoom-punch",
		recommendedBeatId: "beat-hyperpop",
		previewImageUrl: "/images/scene-fitness-energy.jpg",
		aiPromptDirective:
			"Maximize retention with relentless forward momentum, rapid pattern interrupts, bold 2-4 word impact statements, and punchy transitions.",
	},
];

export const TRENDING_BEATS: TrendingBeat[] = [
	{
		id: "beat-phonk",
		title: "Midnight Drift Phonk",
		genre: "Phonk",
		bpm: 138,
		mood: "High-Impact · Product & Gym",
		durationSec: 30,
		accentHex: "#FF2E54",
	},
	{
		id: "beat-lofi",
		title: "Velvet Tape Lo-Fi",
		genre: "Lo-Fi Chill",
		bpm: 86,
		mood: "Warm · POV & Rituals",
		durationSec: 30,
		accentHex: "#F59E0B",
	},
	{
		id: "beat-house",
		title: "Rooftop Club House",
		genre: "Tech House",
		bpm: 124,
		mood: "Clean Groove · Explainers",
		durationSec: 30,
		accentHex: "#3B82F6",
	},
	{
		id: "beat-amapiano",
		title: "Golden Hour Amapiano",
		genre: "Amapiano",
		bpm: 112,
		mood: "Bouncy · Lifestyle & Travel",
		durationSec: 30,
		accentHex: "#10B981",
	},
	{
		id: "beat-drill",
		title: "Concrete Skyline Drill",
		genre: "UK Drill",
		bpm: 140,
		mood: "Sharp · Streetwear & Drops",
		durationSec: 30,
		accentHex: "#E4E4E7",
	},
	{
		id: "beat-hyperpop",
		title: "Neon Surge Hyperpop",
		genre: "Hyperpop",
		bpm: 148,
		mood: "Electric · Fast Montages",
		durationSec: 30,
		accentHex: "#EC4899",
	},
];

export const CONTEXT_INSTRUCTION_PRESETS: { label: string; value: string }[] = [
	{
		label: "Founder Launch",
		value:
			"Direct founder voice, zero corporate buzzwords. Open with a bold problem hook in under 2 seconds, show tactile product proof, and end with a clear early-access CTA.",
	},
	{
		label: "Aesthetic Editorial",
		value:
			"Calm, design-obsessed tone. Short 4-word poetic captions, sensory voiceover lines, no exclamation marks, keep text in lower-middle safe zone.",
	},
	{
		label: "High-Retention Guide",
		value:
			"Fast-paced educational cadence for Gen-Z & Millennial creators. Structure as Hook -> 3 concrete steps -> Save-worthy takeaway.",
	},
	{
		label: "Streetwear Drop",
		value:
			"Confident, scarce, editorial fashion direction. Emphasize fabric details, limited quantities, and clean typography over heavy hype text.",
	},
];

export const ELEVENLABS_DEFAULT_VOICES: ElevenLabsVoice[] = [
	{
		voiceId: "TxGEqnHWrfWFTfGW9XjX",
		name: "Josh",
		tone: "Young · Deep & Punchy",
		category: "premade",
		description:
			"American male creator voice built for fast-paced hooks and product drops.",
	},
	{
		voiceId: "21m00Tcm4TlvDq8ikWAM",
		name: "Rachel",
		tone: "Calm · Warm Editorial",
		category: "premade",
		description:
			"Clear, natural American female narration ideal for lifestyle and founder stories.",
	},
	{
		voiceId: "pNInz6obpgDQGcFmaJgB",
		name: "Adam",
		tone: "Deep · Documentary Authority",
		category: "premade",
		description:
			"Resonant middle-aged male voice for authoritative explainers and brand films.",
	},
	{
		voiceId: "ErXwobaYiN019PkySvjV",
		name: "Antoni",
		tone: "Well-Rounded · Energetic",
		category: "premade",
		description:
			"Crisp, expressive male narrator suited for launch promos and social ads.",
	},
	{
		voiceId: "MF3mGyEYCl7XYWbV9V6O",
		name: "Elli",
		tone: "Young · Bright UGC",
		category: "premade",
		description:
			"Expressive young female voice great for relatable TikTok & Reels storytelling.",
	},
	{
		voiceId: "XB0fDUnXU5powFXDhCwa",
		name: "Charlotte",
		tone: "Smooth · Refined Luxury",
		category: "premade",
		description:
			"Composed English-Swedish female voice for fashion, rituals, and lookbooks.",
	},
	{
		voiceId: "TX3LPaxmHKxFdv7VOQHJ",
		name: "Liam",
		tone: "Articulate · Modern Creator",
		category: "premade",
		description:
			"Neutral, clean male creator voice for tutorials and SaaS walkthroughs.",
	},
	{
		voiceId: "XrExE9yKIg1WjnnlVkGX",
		name: "Matilda",
		tone: "Warm · Friendly Storyteller",
		category: "premade",
		description:
			"Upbeat, inviting female voice for educational carousels and brand stories.",
	},
	{
		voiceId: "N2lVS1w4EtoT3dr4eOWO",
		name: "Callum",
		tone: "Gritty · High-Impact",
		category: "premade",
		description:
			"Intense, textured male voice tailored for bold drops and fitness reels.",
	},
	{
		voiceId: "onwK4e9ZLuTAKqWW03F9",
		name: "Daniel",
		tone: "British · Crisp Presenter",
		category: "premade",
		description:
			"Polished British male voice for high-trust reviews and editorial briefings.",
	},
];

export const VOICEOVER_VOICES: { id: string; label: string; tone: string }[] =
	ELEVENLABS_DEFAULT_VOICES.map((v) => ({
		id: v.voiceId,
		label: v.name,
		tone: v.tone,
	}));

export const VO_STYLE_TEMPLATES: VoStyleTemplate[] = [
	{
		id: "vo-high-retention",
		name: "High-Retention Creator",
		voiceName: "Josh",
		elevenLabsVoiceId: "TxGEqnHWrfWFTfGW9XjX",
		elevenLabsVoiceName: "Josh (ElevenLabs)",
		toneLabel: "Fast · Punchy Hook",
		stylePrompt:
			"Crisp, fast-paced, high-retention TikTok and Reels creator voice with sharp hook emphasis",
	},
	{
		id: "vo-warm-editorial",
		name: "Warm Editorial Storyteller",
		voiceName: "Rachel",
		elevenLabsVoiceId: "21m00Tcm4TlvDq8ikWAM",
		elevenLabsVoiceName: "Rachel (ElevenLabs)",
		toneLabel: "Warm · Authentic",
		stylePrompt:
			"Warm, grounded, editorial founder voice with natural conversational pacing",
	},
	{
		id: "vo-deep-authority",
		name: "Deep Documentary Authority",
		voiceName: "Adam",
		elevenLabsVoiceId: "pNInz6obpgDQGcFmaJgB",
		elevenLabsVoiceName: "Adam (ElevenLabs)",
		toneLabel: "Deep · Confident",
		stylePrompt:
			"Calm, authoritative documentary narrator with confident low-register clarity",
	},
	{
		id: "vo-bold-trailer",
		name: "Bold Product Launch",
		voiceName: "Callum",
		elevenLabsVoiceId: "N2lVS1w4EtoT3dr4eOWO",
		elevenLabsVoiceName: "Callum (ElevenLabs)",
		toneLabel: "Bold · High-Impact",
		stylePrompt:
			"Bold, high-impact launch announcement narrator with urgent drop energy",
	},
	{
		id: "vo-bright-ugc",
		name: "Bright Conversational UGC",
		voiceName: "Elli",
		elevenLabsVoiceId: "MF3mGyEYCl7XYWbV9V6O",
		elevenLabsVoiceName: "Elli (ElevenLabs)",
		toneLabel: "Friendly · Casual",
		stylePrompt:
			"Bright, friendly, casual creator-to-camera UGC delivery that feels spontaneous",
	},
	{
		id: "vo-calm-ritual",
		name: "Calm Aesthetic Ritual",
		voiceName: "Charlotte",
		elevenLabsVoiceId: "XB0fDUnXU5powFXDhCwa",
		elevenLabsVoiceName: "Charlotte (ElevenLabs)",
		toneLabel: "Soft · Unhurried",
		stylePrompt:
			"Soft, calm, unhurried aesthetic voiceover for mindful lifestyle and morning ritual montages",
	},
];

export const INITIAL_SCENES: SceneClip[] = [
	{
		id: "scene-1",
		title: "01 · Hook Reveal",
		visualPrompt:
			"Tight macro shot of matte obsidian sneaker resting on dark basalt stone.",
		narrationLine:
			"Stop scrolling. Five hundred numbered pairs drop this Friday and zero restocks are coming.",
		hookBadge: "0-2s Hook",
		durationSec: 3.4,
		mediaType: "image",
		mediaUrl: "/images/scene-product-drop.jpg",
		assetCategory: "product",
		cameraMotion: "zoom-punch",
		colorGrade: "clean",
		transitionOut: { type: "whip-left", durationSec: 0.35 },
		caption: {
			text: "STOP SCROLLING FOR THIS DROP",
			subtext: "500 numbered pairs · Zero restocks",
			style: "bold-impact",
			position: "upper",
			animation: "pop",
		},
		accentColor: "#FF2E54",
	},
	{
		id: "scene-2",
		title: "02 · Craft & Studio",
		visualPrompt:
			"Behind-the-scenes color suite and hardware workbench at night.",
		narrationLine:
			"We spent eight months refining every matte seam inside late-night studio sessions.",
		hookBadge: "Proof Beat",
		durationSec: 3.4,
		mediaType: "image",
		mediaUrl: "/images/scene-creator-desk.jpg",
		assetCategory: "desk",
		cameraMotion: "pan-left",
		colorGrade: "teal-amber",
		transitionOut: { type: "zoom-burst", durationSec: 0.35 },
		caption: {
			text: "BUILT IN LATE-NIGHT STUDIO SESSIONS",
			subtext: "Every stitch tested under pressure",
			style: "kinetic-highlight",
			position: "center",
			animation: "slide-up",
		},
		accentColor: "#3B82F6",
	},
	{
		id: "scene-3",
		title: "03 · Street Motion",
		visualPrompt:
			"Twilight crosswalk movement showing silhouette and drape in rain.",
		narrationLine:
			"Engineered with a weather-sealed upper that holds up on rain-slicked city streets.",
		hookBadge: "In Motion",
		durationSec: 3.4,
		mediaType: "image",
		mediaUrl: "/images/scene-streetwear-lookbook.jpg",
		assetCategory: "streetwear",
		cameraMotion: "pan-right",
		colorGrade: "cinema-warm",
		transitionOut: { type: "film-flash", durationSec: 0.4 },
		caption: {
			text: "ENGINEERED FOR CITY RAIN & LATE NIGHTS",
			subtext: "Waterproof shell · Matte finish",
			style: "outline-pop",
			position: "lower",
			animation: "type-reveal",
		},
		accentColor: "#FF2E54",
	},
	{
		id: "scene-4",
		title: "04 · Performance Payoff",
		visualPrompt: "Full sprint under overhead track spotlights.",
		narrationLine:
			"Early access opens Friday at nine. Comment DROP and we will send your private link.",
		hookBadge: "CTA Payoff",
		durationSec: 3.6,
		mediaType: "image",
		mediaUrl: "/images/scene-fitness-energy.jpg",
		assetCategory: "fitness",
		cameraMotion: "zoom-in",
		colorGrade: "vivid-pop",
		transitionOut: { type: "dissolve", durationSec: 0.35 },
		caption: {
			text: "EARLY ACCESS OPENS FRIDAY 9AM",
			subtext: 'Comment "DROP" for the private link',
			style: "bold-impact",
			position: "center",
			animation: "pop",
		},
		accentColor: "#FF2E54",
	},
];

export function getDefaultScheduledLocalIso(): string {
	const d = new Date(Date.now() + 2 * 60 * 60 * 1000);
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Fixed timestamp so server-rendered sample rows match the client on hydration.
export const SAMPLE_SCHEDULED_AT = "2026-11-20T09:00";

export function createDefaultPublishSettings(
	platform: PlatformTarget = "both",
	scheduledAt: string = getDefaultScheduledLocalIso(),
): PublishSettings {
	return {
		channels: {
			tiktok: platform === "tiktok" || platform === "both",
			instagram: platform === "reels" || platform === "both",
			youtube: false,
		},
		aiLabelEnabled: true,
		aiLabelChannels: {
			tiktok: true,
			instagram: true,
			youtube: true,
		},
		youtubeNotForKids: true,
		publishMode: "now",
		scheduledAt,
	};
}

export const INITIAL_PUBLISH_KIT: PublishKit = {
	captionCopy:
		'Built from late-night prototypes to Friday’s 500-pair drop. Matte basalt finish, weather-sealed upper, zero restocks once the vault closes. Comment "DROP" and I’ll DM the early-access link before public release.',
	hashtags: [
		"#ProductDrop",
		"#StreetwearDesign",
		"#LimitedRelease",
		"#StudioBehindTheScenes",
		"#ReelsCreative",
		"#TikTokFinds",
	],
	pinnedComment:
		'Vault opens Friday 9:00 AM EST. Drop "DROP" below for early access.',
	coverTitle: "500 PAIRS ONLY · FRIDAY 9AM",
	coverImageUrl: "/images/scene-product-drop.jpg",
	contextAlignmentNotes: [
		"2-second pattern-interrupt hook placed in upper safe zone",
		"Shows studio craftsmanship before street motion proof",
		"Direct comment-trigger CTA tuned for TikTok & Reels saves",
	],
};

export const INITIAL_BATCH_ITEMS: ContentItem[] = [
	{
		id: "item-starter-1",
		title: "Matte Basalt 500-Pair Drop",
		hookLine: "Stop scrolling for Friday’s 500-pair vault release.",
		angleRationale:
			"Leads with strict scarcity and late-night studio proof before a comment-trigger CTA.",
		platform: "both",
		goal: "product-drop",
		contextInstruction: CONTEXT_INSTRUCTION_PRESETS[0].value,
		styleId: "fast-drop",
		voStyleId: "vo-high-retention",
		beatId: "beat-phonk",
		targetDurationSec: 14,
		status: "storyboard_ready",
		approved: true,
		scenes: INITIAL_SCENES,
		audioTrack: null,
		voiceover: null,
		voiceoverScript: INITIAL_SCENES.map((s) => s.narrationLine).join(" "),
		voiceName: "Josh",
		elevenLabsVoiceId: "TxGEqnHWrfWFTfGW9XjX",
		voiceStylePrompt:
			"Crisp, fast-paced, high-retention TikTok and Reels creator voice with sharp hook emphasis",
		publishKit: INITIAL_PUBLISH_KIT,
		publishSettings: createDefaultPublishSettings("both", SAMPLE_SCHEDULED_AT),
		renderedMp4: null,
	},
	{
		id: "item-starter-2",
		title: "6AM Concrete Pour-Over Ritual",
		hookLine: "Why the quietest five minutes of my morning happen at 6AM.",
		angleRationale:
			"Aesthetic sensory hook designed for high completion rates and saves on Reels.",
		platform: "reels",
		goal: "brand-story",
		contextInstruction: CONTEXT_INSTRUCTION_PRESETS[1].value,
		styleId: "ritual-aesthetic",
		voStyleId: "vo-calm-ritual",
		beatId: "beat-amapiano",
		targetDurationSec: 18,
		status: "queued",
		approved: false,
		scenes: [],
		audioTrack: null,
		voiceover: null,
		voiceoverScript: "",
		voiceName: "Charlotte",
		elevenLabsVoiceId: "XB0fDUnXU5powFXDhCwa",
		voiceStylePrompt:
			"Soft, calm, unhurried aesthetic voiceover for mindful lifestyle and morning ritual montages",
		publishKit: {
			captionCopy: "Five quiet minutes before the inbox wakes up.",
			hashtags: [
				"#MorningRitual",
				"#PourOverCoffee",
				"#MinimalistLiving",
				"#ReelsAesthetic",
			],
			pinnedComment: "Which brew method is your daily non-negotiable?",
			coverTitle: "6AM POUR-OVER RITUAL",
			coverImageUrl: "/images/scene-coffee-ritual.jpg",
			contextAlignmentNotes: ["Lowercase editorial tone", "Golden hour pacing"],
		},
		publishSettings: createDefaultPublishSettings("reels", SAMPLE_SCHEDULED_AT),
		renderedMp4: null,
	},
	{
		id: "item-starter-3",
		title: "Shibuya Rain Coat Lookbook",
		hookLine: "Three silhouettes built for wet asphalt and midnight transit.",
		angleRationale:
			"High-contrast editorial lookbook format highlighting fabric drape in motion.",
		platform: "tiktok",
		goal: "viral-reach",
		contextInstruction: CONTEXT_INSTRUCTION_PRESETS[3].value,
		styleId: "lookbook-editorial",
		voStyleId: "vo-deep-authority",
		beatId: "beat-drill",
		targetDurationSec: 15,
		status: "queued",
		approved: false,
		scenes: [],
		audioTrack: null,
		voiceover: null,
		voiceoverScript: "",
		voiceName: "Adam",
		elevenLabsVoiceId: "pNInz6obpgDQGcFmaJgB",
		voiceStylePrompt:
			"Calm, authoritative documentary narrator with confident low-register clarity",
		publishKit: {
			captionCopy: "Autumn/Winter transit capsule, rain-tested across Tokyo.",
			hashtags: [
				"#StreetwearLookbook",
				"#Outerwear",
				"#TokyoStyle",
				"#MenswearReels",
			],
			pinnedComment: 'Drop "COAT" for sizing & fabric specs.',
			coverTitle: "SHIBUYA TRANSIT CAPSULE",
			coverImageUrl: "/images/scene-streetwear-lookbook.jpg",
			contextAlignmentNotes: [
				"High-contrast monochrome grade",
				"Glitch slice pacing",
			],
		},
		publishSettings: createDefaultPublishSettings(
			"tiktok",
			SAMPLE_SCHEDULED_AT,
		),
		renderedMp4: null,
	},
	{
		id: "item-starter-4",
		title: "Weekend Trail Run Gear Check",
		hookLine: "Everything in my vest for a 20K, and what I left at home.",
		angleRationale:
			"Packing-list format that invites saves and comment-section debate.",
		platform: "both",
		goal: "education",
		contextInstruction: CONTEXT_INSTRUCTION_PRESETS[0].value,
		styleId: "fast-drop",
		voStyleId: "vo-high-retention",
		beatId: "beat-phonk",
		targetDurationSec: 16,
		status: "error",
		approved: false,
		errorMessage:
			"Voiceover failed: ElevenLabs rejected the API key (sample error).",
		scenes: INITIAL_SCENES,
		audioTrack: null,
		voiceover: null,
		voiceoverScript: "",
		voiceName: "Josh",
		elevenLabsVoiceId: "TxGEqnHWrfWFTfGW9XjX",
		voiceStylePrompt:
			"Crisp, fast-paced, high-retention TikTok and Reels creator voice with sharp hook emphasis",
		publishKit: {
			captionCopy: "The 20K vest list, trimmed down.",
			hashtags: ["#TrailRunning", "#GearCheck", "#RunTok"],
			pinnedComment: "What is the one item you never run without?",
			coverTitle: "THE 20K VEST LIST",
			coverImageUrl: "/images/scene-fitness-energy.jpg",
			contextAlignmentNotes: ["Packing-list pacing"],
		},
		publishSettings: createDefaultPublishSettings("both", SAMPLE_SCHEDULED_AT),
		renderedMp4: null,
	},
];

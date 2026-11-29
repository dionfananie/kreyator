import type {
	AssetCategory,
	PlatformTarget,
	PublishSettings,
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

/**
 * Built-in video templates: the Kreyator skills (github.com/dionfananie/kreyator-explainer).
 * `skill` is what the AI follows for structure, length and on-screen text;
 * `look` is the render look (server/render/piece.ts). Example videos are real
 * outputs of these skills. Users add their own templates from a skill file or
 * a GitHub repo (Settings -> Template video).
 */
export const VIDEO_STYLE_TEMPLATES: VideoStyleTemplate[] = [
	{
		id: "biografi-explainer",
		name: "Biografi Editorial",
		tagline: "Profil tokoh: kartu besar, tag Anton, wipe warna, subtitle burn-in.",
		description: "Video biografi atau profil tokoh 75 detik bergaya motion graphic editorial.",
		look: "biografi",
		source: "builtin",
		sourceUrl: "https://github.com/dionfananie/kreyator-explainer/tree/main/skills/biografi-explainer",
		pacingLabel: "Editorial · ±4 dtk/adegan",
		avgSceneDurationSec: 4.2,
		defaultTransition: "whip-left",
		secondaryTransition: "whip-right",
		transitionDurationSec: 0.5,
		defaultCaptionStyle: "bold-impact",
		defaultCaptionPosition: "center",
		defaultCaptionAnimation: "pop",
		defaultColorGrade: "clean",
		defaultCameraMotion: "zoom-in",
		recommendedBeatId: "beat-lofi",
		previewImageUrl: "/templates/biografi-pandji-cover.jpg",
		exampleVideoUrl: "/templates/biografi-pandji.mp4",
		aiPromptDirective:
			"Tell one person's life as a chronological story with dates, turning points and a payoff; every scene lands one name, year or role as a bold tag.",
		skill: `Biografi Editorial (from the biografi-explainer skill)
- Target 75 seconds: about 150-170 spoken words (68-73 s of voice). If the material is short, add facts you are sure of; never invent numbers, quotes, records or dates. Avoid controversy unless the creator asks.
- Hook: who this person is in one surprising line (a contrast, a little-known fact), then their story in order: origin, the turn, the breakthrough, what they are known for now, a closing thought.
- One scene per breath: 8-12 scenes, each with one moment of the life. On-screen text is a bold tag: the person's name, a year, a role or a title (2-5 words, uppercase works), never a full sentence.
- Visual per scene: a portrait or archive photo moment of that person (where they are, what they do), described so it can be found on Wikimedia or news photos; credit matters.
- Close with the channel's follow line as the last scene. For the channel "bang oppia" it is exactly: "Mau tau hal-hal menarik lainnya? Follow bang oppia."`,
	},
	{
		id: "vox-explainer",
		name: "Vox Kolase Koran",
		tagline: "Isu & data: kertas sobek, judul serif, stabilo kuning, satu aksen merah.",
		description: "Explainer isu atau data 75 detik bergaya kolase kertas koran ala Vox, gerak stop-motion 12 fps.",
		look: "vox",
		source: "builtin",
		sourceUrl: "https://github.com/dionfananie/kreyator-explainer/tree/main/skills/vox-explainer",
		pacingLabel: "Stop-motion · 4-7 dtk/shot",
		avgSceneDurationSec: 5.5,
		defaultTransition: "slide-up",
		secondaryTransition: "dissolve",
		transitionDurationSec: 0.45,
		defaultCaptionStyle: "minimal-editorial",
		defaultCaptionPosition: "upper",
		defaultCaptionAnimation: "slide-up",
		defaultColorGrade: "cinema-warm",
		defaultCameraMotion: "pan-right",
		recommendedBeatId: "beat-lofi",
		previewImageUrl: "/templates/vox-kelas-menengah-cover.jpg",
		exampleVideoUrl: "/templates/vox-kelas-menengah.mp4",
		aiPromptDirective:
			"Explain an issue with data like a Vox newsprint collage: hook, the numbers, the turn, the consequence, the payoff; one key word per beat gets the highlighter.",
		skill: `Vox Kolase Koran (from the vox-explainer skill)
- Target about 75 seconds: 150-175 spoken words. Structure in 6-7 beats plus the CTA: hook under 3 s -> the data -> the turn -> the consequence -> the payoff -> CTA.
- Each beat has a 2-3 word headline (serif, uppercase) and its key word gets the yellow highlighter; use red only for the one thing that matters most (a stamp like "TURUN", "NAIK", "MITOS").
- Every number shown on screen needs a real source and year (BPS, IMF, World Bank, official reports). If you are not sure of a number, do not show it; describe the trend instead.
- Cuts every 4-7 seconds: two shots per beat (wide with the headline, then a detail such as a paper chart, a bill, a stamp, people cut-outs).
- Treat sensitive social and economic topics fairly: no blaming groups; turn percentages into human stories or absolute numbers.
- Close with the channel's follow line. For the channel "bang oppia" it is exactly: "Mau tau hal-hal menarik lainnya? Follow bang oppia."`,
	},
	{
		id: "whiteboard-explainer",
		name: "Whiteboard Spidol",
		tagline: "Konsep & angka digambar spidol di papan tulis, ganti adegan dengan penghapus.",
		description: "Explainer konsep atau hitungan 50-90 detik bergaya papan tulis: spidol di tangan, penghapus antar adegan.",
		look: "whiteboard",
		source: "builtin",
		sourceUrl: "https://github.com/dionfananie/kreyator-explainer/tree/main/skills/whiteboard-explainer",
		pacingLabel: "Gambar tangan · 2-4 dtk/beat",
		avgSceneDurationSec: 3.5,
		defaultTransition: "dissolve",
		secondaryTransition: "slide-up",
		transitionDurationSec: 0.6,
		defaultCaptionStyle: "kinetic-highlight",
		defaultCaptionPosition: "center",
		defaultCaptionAnimation: "type-reveal",
		defaultColorGrade: "clean",
		defaultCameraMotion: "pan-right",
		recommendedBeatId: "beat-lofi",
		previewImageUrl: "/templates/whiteboard-rp1-miliar-cover.jpg",
		exampleVideoUrl: "/templates/whiteboard-rp1-miliar.mp4",
		aiPromptDirective:
			"Explain one concept or calculation as if drawing it live on a whiteboard: question hook, build the idea step by step with arrows and numbers, one emphasised key number, a short takeaway.",
		skill: `Whiteboard Spidol (from the whiteboard-explainer skill)
- Length 50-90 seconds, 6-10 beats. The hook (a question or a surprising number) is gone within about 2 seconds; then something new appears every 1-2 seconds.
- Build the idea step by step like a teacher drawing live: a heading, labels that land on what they label, arrows for cause and flow, a counter or simple chart for numbers.
- One emphasis moment on the key number or insight (it is written biggest, circled in red). End with a short takeaway line held about a second.
- On-screen text is marker lettering: headings 2-4 words, labels 1-3 words, key numbers written as digits (Rp1 miliar, 25 tahun). Double-check every calculation and fact shown.
- When the story moves to a new idea, the board is wiped with the eraser; when it builds on the last idea, keep drawing on the same board.
- Close with the channel's follow line. For the channel "bang oppia" it is exactly: "Mau tau hal-hal menarik lainnya? Follow bang oppia."`,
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

/**
 * How the narration is delivered. The voice itself always comes from the
 * user's ElevenLabs account (Indonesian voices); a style only sets
 * ElevenLabs voice_settings (stability, style exaggeration, speed).
 */
export const VO_STYLE_TEMPLATES: VoStyleTemplate[] = [
	{
		id: "vo-high-retention",
		name: "Cepat & Nendang",
		toneLabel: "Cepat · Hook tajam",
		stylePrompt: "Tempo cepat, penekanan kuat di hook, cocok untuk TikTok dan Reels",
		voiceSettings: { stability: 0.35, similarity_boost: 0.8, style: 0.45, speed: 1.1, use_speaker_boost: true },
	},
	{
		id: "vo-warm-editorial",
		name: "Hangat Bercerita",
		toneLabel: "Hangat · Natural",
		stylePrompt: "Hangat dan santai seperti ngobrol, tempo natural",
		voiceSettings: { stability: 0.5, similarity_boost: 0.75, style: 0.25, speed: 1.0, use_speaker_boost: true },
	},
	{
		id: "vo-deep-authority",
		name: "Dokumenter Berwibawa",
		toneLabel: "Tenang · Meyakinkan",
		stylePrompt: "Narator dokumenter yang tenang, jelas, dan berwibawa",
		voiceSettings: { stability: 0.7, similarity_boost: 0.8, style: 0.15, speed: 0.95, use_speaker_boost: true },
	},
	{
		id: "vo-bold-trailer",
		name: "Lantang & Berenergi",
		toneLabel: "Lantang · Mendesak",
		stylePrompt: "Energi tinggi seperti pengumuman peluncuran produk",
		voiceSettings: { stability: 0.3, similarity_boost: 0.8, style: 0.6, speed: 1.08, use_speaker_boost: true },
	},
	{
		id: "vo-bright-ugc",
		name: "Ceria Santai",
		toneLabel: "Ramah · Kasual",
		stylePrompt: "Ceria dan spontan seperti kreator yang bicara ke kamera",
		voiceSettings: { stability: 0.4, similarity_boost: 0.75, style: 0.4, speed: 1.04, use_speaker_boost: true },
	},
	{
		id: "vo-calm-ritual",
		name: "Lembut & Pelan",
		toneLabel: "Lembut · Tidak terburu-buru",
		stylePrompt: "Lembut, tenang, dan pelan untuk konten estetik",
		voiceSettings: { stability: 0.75, similarity_boost: 0.75, style: 0.1, speed: 0.9, use_speaker_boost: false },
	},
];

export function getDefaultScheduledLocalIso(): string {
	const d = new Date(Date.now() + 2 * 60 * 60 * 1000);
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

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

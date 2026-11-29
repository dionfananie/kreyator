import { useEffect, useState } from "react";
import { BookOpen, Check } from "lucide-react";

import {
	CAPTION_RULES,
	IDEA_RULES,
	SCRIPT_RULES,
	STORYBOARD_RULES,
	type ChannelKnowledge,
} from "../../../../server/ai/knowledge";
import { ApiRequestError, api } from "../../../shared/api";
import { useSettings } from "../use-settings";
import { Spinner, btnPrimary, cardCls, inputCls, labelCls } from "./ui";

interface Channel {
	id: string;
	name: string;
	description: string;
	platform: string;
	contentStyle: string;
	knowledge: ChannelKnowledge;
}

type Form = Omit<Channel, "id" | "knowledge"> & Required<{ [K in keyof ChannelKnowledge]: string }>;

const EMPTY: Form = {
	name: "Channel utama",
	description: "",
	platform: "tiktok",
	contentStyle: "",
	audience: "",
	tone: "",
	formats: "",
	avoid: "",
	examples: "",
	notes: "",
};

const toForm = (c: Channel): Form => ({
	name: c.name,
	description: c.description,
	platform: c.platform,
	contentStyle: c.contentStyle,
	audience: c.knowledge.audience ?? "",
	tone: c.knowledge.tone ?? "",
	formats: c.knowledge.formats ?? "",
	avoid: c.knowledge.avoid ?? "",
	examples: c.knowledge.examples ?? "",
	notes: c.knowledge.notes ?? "",
});

const FIELDS: { key: keyof Form; label: string; hint: string; rows?: number; max: number }[] = [
	{ key: "description", label: "Tentang channel", hint: "Contoh: sejarah dan fakta unik Indonesia, dibawakan santai.", rows: 2, max: 500 },
	{ key: "audience", label: "Target penonton", hint: "Contoh: 18-30 tahun, suka sejarah tapi bosan pelajaran sekolah.", rows: 2, max: 500 },
	{ key: "tone", label: "Gaya bahasa", hint: "Contoh: santai, pakai 'kamu', sedikit jenaka, tanpa bahasa gaul berlebihan.", rows: 2, max: 500 },
	{ key: "contentStyle", label: "Gaya konten", hint: "Contoh: faceless, narasi voice over, visual arsip dan ilustrasi.", rows: 2, max: 500 },
	{ key: "formats", label: "Format andalan", hint: "Contoh: 'fakta yang jarang diketahui', mitos vs fakta, kisah tokoh dalam 60 detik.", rows: 2, max: 800 },
	{ key: "avoid", label: "Yang harus dihindari", hint: "Contoh: SARA, politik praktis, klaim tanpa sumber, kata 'guys'.", rows: 2, max: 500 },
	{ key: "examples", label: "Contoh naskah yang bagus", hint: "Tempel 1-3 naskah atau hook favoritmu. AI meniru rasanya, bukan menyalin.", rows: 6, max: 3000 },
	{ key: "notes", label: "Catatan lain", hint: "Apa pun yang perlu selalu diingat AI untuk channel ini.", rows: 2, max: 1500 },
];

const BUILT_IN = [
	["Ide", IDEA_RULES],
	["Naskah", SCRIPT_RULES],
	["Storyboard", STORYBOARD_RULES],
	["Caption", CAPTION_RULES],
] as const;

/**
 * What the AI knows about a channel, on top of the built-in video editor craft.
 * Sent with every step (ideas, script, storyboard, caption) for that channel.
 */
export function ChannelKnowledgeSettings() {
	const s = useSettings();
	const [channels, setChannels] = useState<Channel[] | null>(null);
	const [selected, setSelected] = useState<string | null>(null);
	const [form, setForm] = useState<Form>(EMPTY);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		api<{ channels: Channel[] }>("/api/v1/channels")
			.then((r) => {
				setChannels(r.channels);
				const first = r.channels[r.channels.length - 1] ?? null; // oldest = the main channel
				setSelected(first?.id ?? null);
				setForm(first ? toForm(first) : EMPTY);
			})
			.catch((err) => setError(err instanceof Error ? err.message : "Channel gagal dimuat."));
	}, []);

	const pick = (id: string) => {
		const c = channels?.find((x) => x.id === id);
		if (!c) return;
		setSelected(id);
		setForm(toForm(c));
		setError(null);
	};

	const save = async () => {
		setSaving(true);
		setError(null);
		const body = {
			name: form.name.trim() || "Channel utama",
			description: form.description,
			platform: form.platform,
			contentStyle: form.contentStyle,
			knowledge: {
				audience: form.audience,
				tone: form.tone,
				formats: form.formats,
				avoid: form.avoid,
				examples: form.examples,
				notes: form.notes,
			},
		};
		try {
			const res = selected
				? await api<{ channel: Channel }>(`/api/v1/channels/${selected}`, { method: "PATCH", body })
				: await api<{ channel: Channel }>("/api/v1/channels", { method: "POST", body });
			setChannels((list) => [res.channel, ...(list ?? []).filter((c) => c.id !== res.channel.id)]);
			setSelected(res.channel.id);
			setForm(toForm(res.channel));
			s.say("Pengetahuan channel disimpan. Dipakai di ide, naskah, storyboard, dan caption berikutnya.");
		} catch (err) {
			setError(
				err instanceof ApiRequestError && err.fieldErrors
					? Object.values(err.fieldErrors)[0] ?? err.message
					: err instanceof Error
						? err.message
						: "Gagal menyimpan.",
			);
		} finally {
			setSaving(false);
		}
	};

	return (
		<section className="space-y-4">
			<div>
				<h2 className="font-display text-lg font-semibold">Channel &amp; AI</h2>
				<p className="mt-1 max-w-2xl text-sm text-ink-muted">
					AI Kreyator sudah membawa pengetahuan editor video pendek (hook, tempo, shot, caption). Di sini kamu
					menambahkan pengetahuan khusus channel-mu. Semua isian opsional; dipakai di setiap ide, naskah,
					storyboard, dan caption untuk channel ini.
				</p>
			</div>

			{!channels && !error ? (
				<p className="flex items-center gap-2 text-sm text-ink-muted">
					<Spinner /> Memuat channel…
				</p>
			) : (
				<div className={`${cardCls} space-y-4`}>
					<div className="grid gap-3 sm:grid-cols-[1fr_1fr_160px]">
						{channels && channels.length > 1 && (
							<label className="block text-xs">
								<span className={labelCls}>Channel</span>
								<select value={selected ?? ""} onChange={(e) => pick(e.target.value)} className={inputCls}>
									{channels.map((c) => (
										<option key={c.id} value={c.id}>
											{c.name}
										</option>
									))}
								</select>
							</label>
						)}
						<label className="block text-xs">
							<span className={labelCls}>Nama channel</span>
							<input
								value={form.name}
								maxLength={80}
								onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
								className={inputCls}
							/>
						</label>
						<label className="block text-xs">
							<span className={labelCls}>Platform utama</span>
							<select
								value={form.platform}
								onChange={(e) => setForm((f) => ({ ...f, platform: e.target.value }))}
								className={inputCls}
							>
								<option value="tiktok">TikTok</option>
								<option value="instagram">Instagram Reels</option>
								<option value="youtube">YouTube Shorts</option>
								<option value="facebook">Facebook Reels</option>
							</select>
						</label>
					</div>
					{channels?.length === 0 && (
						<p className="text-xs text-ink-muted">Belum ada channel. Menyimpan form ini membuat channel pertamamu.</p>
					)}

					{FIELDS.map((f) => (
						<label key={f.key} className="block text-xs">
							<span className={labelCls}>{f.label}</span>
							<textarea
								value={form[f.key]}
								rows={f.rows ?? 2}
								maxLength={f.max}
								placeholder={f.hint}
								onChange={(e) => setForm((x) => ({ ...x, [f.key]: e.target.value }))}
								className={`${inputCls} min-h-0 resize-y py-2 leading-relaxed`}
							/>
						</label>
					))}

					{error && (
						<p role="alert" className="text-xs text-danger-ink">
							{error}
						</p>
					)}
					<div className="flex justify-end">
						<button type="button" onClick={save} disabled={saving} className={btnPrimary}>
							{saving ? <Spinner /> : <Check className="size-4" aria-hidden="true" />}
							{saving ? "Menyimpan…" : "Simpan pengetahuan channel"}
						</button>
					</div>
				</div>
			)}

			<details className={`${cardCls} group`}>
				<summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold">
					<BookOpen className="size-4 text-accent" aria-hidden="true" />
					Pengetahuan editor bawaan
					<span className="text-xs font-normal text-ink-muted">(selalu dipakai, tidak perlu diisi)</span>
				</summary>
				<div className="mt-3 space-y-3">
					<p className="text-xs text-ink-muted">
						Aturan yang AI ikuti di setiap langkah. Isian channel di atas lebih diutamakan bila berbeda. Gaya video yang
						kamu pilih per item juga dikirim (tempo dan arahannya).
					</p>
					{BUILT_IN.map(([title, text]) => (
						<div key={title}>
							<p className="text-xs font-semibold text-ink-soft">{title}</p>
							<pre className="mt-1 whitespace-pre-wrap rounded-lg border border-line bg-raised p-3 font-sans text-[11px] leading-relaxed text-ink-muted">
								{text}
							</pre>
						</div>
					))}
				</div>
			</details>
		</section>
	);
}

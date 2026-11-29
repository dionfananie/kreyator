import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CalendarDays, Loader2, Send, X } from "lucide-react";

import { ApiRequestError, api } from "../../../shared/api";
import type { ContentItem } from "../types";

// Publish one or more rendered videos through Tebar. Required choices that the
// platforms ask of the user (TikTok privacy, YouTube title and made-for-kids)
// start empty on purpose: the dialog never picks them.

export interface PublishAccount {
	id: string;
	platform: string;
	name: string;
	username: string | null;
	active: boolean;
	status: string;
	tiktok: { privacyOptions: string[]; publicOnly: boolean; error: boolean } | null;
}

export interface PublishRequest {
	caption: string;
	aiLabel: boolean;
	mode: "now" | "schedule";
	scheduledAt?: string;
	targets: { accountId: string; privacyLevel?: string; youtubeTitle?: string; madeForKids?: boolean }[];
}

const PLATFORM_LABEL: Record<string, string> = {
	tiktok: "TikTok",
	instagram: "Instagram",
	youtube: "YouTube",
	facebook: "Facebook",
	threads: "Threads",
	x: "X",
	linkedin: "LinkedIn",
	linkedin_page: "LinkedIn Page",
	telegram: "Telegram",
	discord: "Discord",
};

const PRIVACY_LABEL: Record<string, string> = {
	PUBLIC_TO_EVERYONE: "Publik",
	MUTUAL_FOLLOW_FRIENDS: "Teman (saling follow)",
	FOLLOWER_OF_CREATOR: "Pengikut",
	SELF_ONLY: "Hanya saya",
};

/** Item channel toggles (TT/IG/YT) preselect matching accounts. */
const CHANNEL_OF: Record<string, "tiktok" | "instagram" | "youtube" | undefined> = {
	tiktok: "tiktok",
	instagram: "instagram",
	youtube: "youtube",
};

/** "2026-12-01T19:00" (local) to ISO with the browser's offset. */
function withOffset(local: string) {
	const d = new Date(local);
	if (Number.isNaN(d.getTime())) return "";
	const off = -d.getTimezoneOffset();
	const sign = off >= 0 ? "+" : "-";
	const hh = String(Math.floor(Math.abs(off) / 60)).padStart(2, "0");
	const mm = String(Math.abs(off) % 60).padStart(2, "0");
	return `${local.length === 16 ? `${local}:00` : local}${sign}${hh}:${mm}`;
}

const defaultLocalTime = () => {
	const d = new Date(Date.now() + 60 * 60 * 1000);
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export const captionOf = (item: ContentItem) =>
	[item.publishKit.captionCopy.trim(), item.publishKit.hashtags.join(" ")].filter(Boolean).join("\n\n");

export function PublishDialog({
	items,
	initialMode,
	initialScheduledAt,
	onClose,
	onSubmit,
}: {
	items: ContentItem[];
	initialMode: "now" | "schedule";
	initialScheduledAt?: string;
	onClose: () => void;
	/** Builds one request per item from the shared choices and sends them. */
	onSubmit: (requests: { itemId: string; body: PublishRequest }[]) => Promise<string | null>;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	const single = items.length === 1 ? items[0] : null;
	const [accounts, setAccounts] = useState<PublishAccount[] | null>(null);
	const [loadError, setLoadError] = useState<{ code: string; message: string } | null>(null);
	const [chosen, setChosen] = useState<Set<string>>(new Set());
	const [privacy, setPrivacy] = useState<Record<string, string>>({});
	const [ytTitle, setYtTitle] = useState(single?.title.slice(0, 100) ?? "");
	const [madeForKids, setMadeForKids] = useState<boolean | null>(null);
	const [caption, setCaption] = useState(single ? captionOf(single) : "");
	const [aiLabel, setAiLabel] = useState(items.every((i) => i.publishSettings.aiLabelEnabled));
	const [mode, setMode] = useState<"now" | "schedule">(initialMode);
	const [when, setWhen] = useState((initialScheduledAt ?? "").slice(0, 16) || defaultLocalTime());
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		const d = ref.current;
		if (d && !d.open) d.showModal();
	}, []);

	// Load accounts once per opening. `items` gets a new identity on every studio
	// refresh; depending on it would reload the list and wipe the user's picks.
	const firstItem = useRef(items[0]);
	useEffect(() => {
		let alive = true;
		api<{ accounts: PublishAccount[] }>("/api/v1/publish/accounts")
			.then(({ accounts: list }) => {
				if (!alive) return;
				setAccounts(list);
				const channels = firstItem.current?.publishSettings.channels;
				const pre = list.filter(
					(a) => a.active && CHANNEL_OF[a.platform] && channels?.[CHANNEL_OF[a.platform]!],
				);
				setChosen(new Set(pre.map((a) => a.id)));
			})
			.catch((err) => {
				if (!alive) return;
				setLoadError({
					code: err instanceof ApiRequestError ? err.code : "ERROR",
					message: err instanceof Error ? err.message : "Akun Tebar gagal dimuat.",
				});
			});
		return () => {
			alive = false;
		};
	}, []);

	// A shown problem goes away as soon as the user changes what it was about.
	useEffect(() => {
		setError(null);
	}, [chosen, privacy, ytTitle, madeForKids, caption, mode, when]);

	const selected = useMemo(() => (accounts ?? []).filter((a) => chosen.has(a.id)), [accounts, chosen]);
	const tiktokNeedingPrivacy = selected.filter((a) => a.platform === "tiktok" && !a.tiktok?.publicOnly);
	const hasYouTube = selected.some((a) => a.platform === "youtube");
	const hasX = selected.some((a) => a.platform === "x");
	const captionLimit = selected.some((a) => a.platform === "x")
		? 280
		: selected.some((a) => a.platform === "threads")
			? 500
			: 2200;

	const problems: string[] = [];
	if (!selected.length) problems.push("Pilih minimal satu akun.");
	for (const a of tiktokNeedingPrivacy)
		if (!privacy[a.id]) problems.push(`Pilih privasi TikTok untuk ${a.name}.`);
	if (hasYouTube && single && !ytTitle.trim()) problems.push("Isi judul YouTube.");
	if (hasYouTube && madeForKids === null) problems.push("Jawab apakah video ini dibuat untuk anak-anak (YouTube).");
	if (single && caption.length > captionLimit)
		problems.push(`Caption terlalu panjang untuk platform terpilih (maksimal ${captionLimit} karakter).`);
	if (mode === "schedule" && (!when || Date.parse(when) < Date.now() + 60_000))
		problems.push("Jadwal harus minimal 1 menit dari sekarang.");

	const submit = async () => {
		if (problems.length) {
			setError(problems[0]);
			return;
		}
		setBusy(true);
		setError(null);
		const requests = items.map((item) => ({
			itemId: item.id,
			body: {
				caption: single ? caption : captionOf(item),
				aiLabel,
				mode,
				...(mode === "schedule" ? { scheduledAt: withOffset(when) } : {}),
				targets: selected.map((a) => ({
					accountId: a.id,
					...(a.platform === "tiktok" && privacy[a.id] ? { privacyLevel: privacy[a.id] } : {}),
					...(a.platform === "youtube"
						? { youtubeTitle: (single ? ytTitle : item.title).trim().slice(0, 100), madeForKids: madeForKids ?? undefined }
						: {}),
				})),
			},
		}));
		const failure = await onSubmit(requests);
		setBusy(false);
		if (failure) setError(failure);
		else onClose();
	};

	const toggle = (id: string) =>
		setChosen((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});

	const actionLabel = mode === "now" ? "Publish sekarang" : "Jadwalkan";

	return (
		<dialog
			ref={ref}
			aria-label="Publish video"
			onClose={onClose}
			onClick={(e) => {
				if (e.target === ref.current && !busy) onClose();
			}}
			className="m-auto w-[min(40rem,calc(100vw-2rem))] rounded-xl border border-line bg-surface p-0 text-ink backdrop:bg-black/70"
		>
			<div className="flex items-start justify-between gap-3 border-b border-line p-5">
				<div>
					<h2 className="font-display text-lg font-semibold">
						{single ? `Publish "${single.title}"` : `Publish ${items.length} video`}
					</h2>
					<p className="mt-0.5 text-xs text-ink-muted">Dikirim lewat Tebar ke akun yang kamu pilih.</p>
				</div>
				<button
					type="button"
					aria-label="Tutup"
					disabled={busy}
					onClick={onClose}
					className="rounded-md p-1.5 text-ink-muted hover:text-ink cursor-pointer"
				>
					<X className="size-4" aria-hidden="true" />
				</button>
			</div>

			<div className="max-h-[70vh] space-y-5 overflow-y-auto p-5 text-sm">
				{/* 1. When */}
				<fieldset className="space-y-2">
					<legend className="text-xs font-semibold text-ink-soft">Kapan</legend>
					<div className="grid gap-2 sm:grid-cols-2">
						{(
							[
								["now", "Publish sekarang", "Langsung dikirim ke semua akun terpilih."],
								["schedule", "Jadwalkan", "Tebar mengirimnya pada waktu yang kamu pilih."],
							] as const
						).map(([value, label, hint]) => (
							<label
								key={value}
								className={`flex cursor-pointer gap-2.5 rounded-lg border p-3 ${
									mode === value ? "border-accent bg-accent/10" : "border-line bg-raised hover:border-line-strong"
								}`}
							>
								<input
									type="radio"
									name="publish-mode"
									value={value}
									checked={mode === value}
									onChange={() => setMode(value)}
									className="mt-0.5 accent-accent"
								/>
								<span>
									<b className="block">{label}</b>
									<span className="text-xs text-ink-muted">{hint}</span>
								</span>
							</label>
						))}
					</div>
					{mode === "schedule" && (
						<label className="flex items-center gap-2 text-xs text-ink-soft">
							<CalendarDays className="size-4" aria-hidden="true" />
							<input
								type="datetime-local"
								value={when}
								onChange={(e) => setWhen(e.target.value)}
								className="rounded-md border border-line bg-raised px-2 py-1.5 text-ink focus:border-accent focus:outline-none"
							/>
							<span className="text-ink-muted">zona waktu perangkatmu</span>
						</label>
					)}
				</fieldset>

				{/* 2. Where */}
				<fieldset className="space-y-2">
					<legend className="text-xs font-semibold text-ink-soft">Akun</legend>
					{loadError ? (
						<div role="alert" className="flex gap-2 rounded-lg border border-amber-400/40 bg-amber-500/10 p-3 text-amber-100">
							<AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
							<span>
								{loadError.code === "NOT_CONNECTED"
									? "Tebar belum terhubung. Hubungkan di Settings → Connector dengan kunci API Tebar-mu, lalu buka popup ini lagi."
									: loadError.message}{" "}
								{loadError.code === "NOT_CONNECTED" && (
									<a href="/settings" className="font-semibold underline">
										Buka Settings
									</a>
								)}
							</span>
						</div>
					) : !accounts ? (
						<p className="flex items-center gap-2 text-ink-muted">
							<Loader2 className="size-4 animate-spin" aria-hidden="true" />
							Memuat akun Tebar…
						</p>
					) : accounts.length === 0 ? (
						<p className="rounded-lg border border-line bg-raised p-3 text-ink-muted">
							Belum ada akun yang bisa menerima video di Tebar-mu. Hubungkan akun di dashboard Tebar.
						</p>
					) : (
						<ul className="space-y-1.5">
							{accounts.map((a) => (
								<li key={a.id} className="rounded-lg border border-line bg-raised p-2.5">
									<label className={`flex items-center gap-2.5 ${a.active ? "cursor-pointer" : "opacity-50"}`}>
										<input
											type="checkbox"
											disabled={!a.active}
											checked={chosen.has(a.id)}
											onChange={() => toggle(a.id)}
											className="accent-accent"
										/>
										<span className="flex-1">
											<b>{PLATFORM_LABEL[a.platform] ?? a.platform}</b>{" "}
											<span className="text-ink-muted">
												{a.username ? `@${a.username}` : a.name}
												{!a.active && ` · ${a.status === "plan_suspended" ? "di luar batas paket Tebar" : "perlu dihubungkan ulang di Tebar"}`}
											</span>
										</span>
									</label>
									{chosen.has(a.id) && a.platform === "tiktok" && (
										<div className="mt-2 pl-6">
											{a.tiktok?.publicOnly ? (
												<p className="text-xs text-ink-muted">Akun bisnis TikTok: video selalu publik.</p>
											) : (
												<label className="flex items-center gap-2 text-xs">
													<span className="text-ink-soft">Privasi TikTok</span>
													<select
														value={privacy[a.id] ?? ""}
														onChange={(e) => setPrivacy((p) => ({ ...p, [a.id]: e.target.value }))}
														className="rounded-md border border-line bg-surface px-2 py-1 text-ink focus:border-accent focus:outline-none"
													>
														<option value="" disabled>
															Pilih privasi…
														</option>
														{(a.tiktok?.privacyOptions.length
															? a.tiktok.privacyOptions
															: Object.keys(PRIVACY_LABEL)
														).map((o) => (
															<option key={o} value={o}>
																{PRIVACY_LABEL[o] ?? o}
															</option>
														))}
													</select>
												</label>
											)}
										</div>
									)}
								</li>
							))}
						</ul>
					)}
				</fieldset>

				{/* 3. Platform questions */}
				{hasYouTube && (
					<fieldset className="space-y-2 rounded-lg border border-line p-3">
						<legend className="px-1 text-xs font-semibold text-ink-soft">YouTube</legend>
						{single ? (
							<label className="block text-xs">
								<span className="text-ink-soft">Judul (maks 100 karakter)</span>
								<input
									value={ytTitle}
									maxLength={100}
									onChange={(e) => setYtTitle(e.target.value)}
									className="mt-1 w-full rounded-md border border-line bg-raised px-2 py-1.5 text-ink focus:border-accent focus:outline-none"
								/>
							</label>
						) : (
							<p className="text-xs text-ink-muted">Judul YouTube memakai judul tiap video.</p>
						)}
						<div className="text-xs">
							<span className="text-ink-soft">Apakah video ini dibuat untuk anak-anak?</span>
							<div className="mt-1 flex gap-4">
								{(
									[
										[false, "Bukan untuk anak-anak"],
										[true, "Ya, untuk anak-anak"],
									] as const
								).map(([v, label]) => (
									<label key={label} className="flex cursor-pointer items-center gap-1.5">
										<input
											type="radio"
											name="made-for-kids"
											checked={madeForKids === v}
											onChange={() => setMadeForKids(v)}
											className="accent-accent"
										/>
										{label}
									</label>
								))}
							</div>
						</div>
					</fieldset>
				)}

				{/* 4. What */}
				{single ? (
					<label className="block text-xs">
						<span className="flex justify-between text-ink-soft">
							<span>Caption</span>
							<span className={caption.length > captionLimit ? "text-danger-ink" : "text-ink-muted"}>
								{caption.length}/{captionLimit}
							</span>
						</span>
						<textarea
							rows={4}
							value={caption}
							onChange={(e) => setCaption(e.target.value)}
							className="mt-1 w-full rounded-md border border-line bg-raised px-2 py-1.5 text-sm text-ink focus:border-accent focus:outline-none"
						/>
					</label>
				) : (
					<p className="text-xs text-ink-muted">Caption dan hashtag tiap video diambil dari Content Review.</p>
				)}
				<label className="flex cursor-pointer items-center gap-2 text-xs">
					<input type="checkbox" checked={aiLabel} onChange={(e) => setAiLabel(e.target.checked)} className="accent-accent" />
					Tandai sebagai konten buatan AI (di platform yang mendukung)
				</label>
				{hasX && (
					<p className="rounded-md border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
						Post ke X dibayar dari saldo Tebar-mu.
					</p>
				)}
			</div>

			<div className="space-y-2 border-t border-line p-4">
				{selected.length > 0 && !loadError && (
					<p className="text-xs text-ink-muted">
						{items.length > 1 ? `${items.length} video` : "1 video"} ke {selected.length} akun:{" "}
						{selected.map((a) => PLATFORM_LABEL[a.platform] ?? a.platform).join(", ")}
						{mode === "now" ? ", sekarang juga." : `, pada ${when.replace("T", " ")}.`}
					</p>
				)}
				{error && (
					<p role="alert" className="text-xs text-danger-ink">
						{error}
					</p>
				)}
				<div className="flex justify-end gap-2">
					<button
						type="button"
						disabled={busy}
						onClick={onClose}
						className="inline-flex min-h-10 items-center rounded-lg border border-line bg-raised px-4 text-sm text-ink-soft hover:text-ink cursor-pointer"
					>
						Batal
					</button>
					<button
						type="button"
						disabled={busy || !!loadError || !accounts}
						onClick={() => void submit()}
						className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-accent-strong px-4 text-sm font-semibold text-white hover:bg-accent-deep disabled:opacity-50 cursor-pointer"
					>
						{busy ? (
							<Loader2 className="size-4 animate-spin" aria-hidden="true" />
						) : mode === "now" ? (
							<Send className="size-4" aria-hidden="true" />
						) : (
							<CalendarDays className="size-4" aria-hidden="true" />
						)}
						{busy ? "Mengirim…" : actionLabel}
					</button>
				</div>
			</div>
		</dialog>
	);
}

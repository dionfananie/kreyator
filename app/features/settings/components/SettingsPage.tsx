import type { ComponentType } from "react";
import {
	AlertTriangle,
	BarChart3,
	Bell,
	Check,
	Clapperboard,
	Cpu,
	LayoutGrid,
	LogOut,
	Plug,
	Server,
	Trash2,
	User,
} from "lucide-react";

import {
	VIDEO_STYLE_TEMPLATES,
	VO_STYLE_TEMPLATES,
} from "../../studio/presets";
import {
	ELEVENLABS,
	FORMATS,
	LLMS,
	PLATFORMS,
	SERVICES,
	TIMEZONES,
	type StepKey,
} from "../data";
import type { ConnectorStateView } from "../model";
import { type Tab, useConnectorPolling, useSettings } from "../use-settings";
import { ConfirmDialog, ConnectDialog, PairDialog } from "./dialogs";
import {
	Badge,
	Meter,
	Pill,
	Spinner,
	Switch,
	btn,
	btnDanger,
	btnGhost,
	btnPrimary,
	cardCls,
	inputCls,
	labelCls,
} from "./ui";

const STATE_LABEL: Record<ConnectorStateView, string> = {
	connected: "Terhubung",
	not_installed: "CLI belum terpasang",
	signed_out: "Belum terhubung",
	error: "Error",
	unknown: "Belum terhubung",
};

const ago = (t: number | null) => {
	if (!t) return "belum pernah";
	const s = Math.round((Date.now() - t) / 1000);
	if (s < 60) return `${s} detik lalu`;
	if (s < 3600) return `${Math.round(s / 60)} menit lalu`;
	return new Date(t).toLocaleString("id-ID");
};

const BADGES: Record<string, { initials: string; color: string }> = {
	...Object.fromEntries(LLMS.map((l) => [l.id, l])),
	elevenlabs: { initials: "EL", color: "#2B2B31" },
	...Object.fromEntries(SERVICES.map((v) => [v.id, v])),
};

const TABS: [Tab, string, ComponentType<{ className?: string }>][] = [
	["llm", "Model AI", Cpu],
	["connector", "Connector", LayoutGrid],
	["defaults", "Default proyek", Clapperboard],
	["notif", "Notifikasi", Bell],
	["account", "Profil & akun", User],
	["usage", "Penggunaan", BarChart3],
];

const TOAST_TONE = {
	ok: "border-emerald-500/40 text-emerald-200",
	err: "border-danger/50 text-danger-ink",
	warn: "border-amber-400/50 text-amber-200",
} as const;

export function SettingsPage({ projectCount }: { projectCount: number }) {
	const s = useSettings();
	useConnectorPolling();
	const { tab, setTab } = s;

	const SaveButton = ({ id, onClick }: { id: string; onClick: () => void }) => (
		<button
			type="button"
			onClick={onClick}
			disabled={s.saving === id}
			className={btnPrimary}
		>
			{s.saving === id ? (
				<>
					<Spinner />
					Menyimpan…
				</>
			) : (
				<>
					<Check className="size-4" aria-hidden="true" />
					Simpan perubahan
				</>
			)}
		</button>
	);

	const m = s.modal;

	return (
		<section
			aria-label="Settings"
			className="min-w-0 flex-1 overflow-y-auto bg-canvas"
		>
			<div className="mx-auto max-w-[1380px] space-y-6 p-4 sm:p-6">
				<div className="border-b border-line pb-5">
					<h1 className="font-display text-2xl font-bold tracking-tight">
						Settings
					</h1>
					<p className="mt-1 text-sm text-ink-muted">
						Atur LLM, connector, default proyek, notifikasi, dan akun.
					</p>
				</div>

				<div className="grid gap-6 lg:grid-cols-[210px_minmax(0,1fr)]">
					<nav
						aria-label="Bagian Settings"
						className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:sticky lg:top-0 lg:mx-0 lg:flex-col lg:self-start lg:overflow-visible lg:px-0"
					>
						{TABS.map(([k, label, Icon]) => (
							<button
								key={k}
								type="button"
								aria-current={tab === k ? "page" : undefined}
								onClick={() => setTab(k)}
								className={`flex min-h-11 shrink-0 cursor-pointer items-center gap-2.5 rounded-lg px-3 text-left text-sm transition-colors ${
									tab === k
										? "bg-raised text-ink"
										: "text-ink-muted hover:bg-surface hover:text-ink"
								}`}
							>
								<Icon
									className={`size-4 ${tab === k ? "text-accent" : ""}`}
									aria-hidden="true"
								/>
								{label}
								{k === "llm" && !s.hasLlm && (
									<span className="rounded border border-amber-400/50 px-1.5 text-[11px] text-amber-300">
										Perlu tindakan
									</span>
								)}
							</button>
						))}
					</nav>

					<div className="min-w-0 space-y-10">
						{tab === "llm" && (
							<section>
								<h2 className="font-display text-lg font-semibold">
									Hubungkan LLM
								</h2>
								<p className="mt-1 max-w-2xl text-sm text-ink-muted">
									Hubungkan satu atau beberapa LLM lewat Kreyator runner di
									komputer kamu: Claude, ChatGPT, dan Gemini memakai login CLI
									langgananmu, DeepSeek dan GLM memakai kunci yang disimpan
									runner.
								</p>
								{s.connectorsError && (
									<p role="alert" className="mt-4 text-sm text-danger-ink">
										{s.connectorsError}
									</p>
								)}
								{s.connectors && !s.runnerOnline && (
									<div
										role="status"
										className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface px-5 py-3 text-sm text-ink-soft"
									>
										<Server className="size-4 text-ink-muted" aria-hidden="true" />
										<span className="flex-1">
											{s.runners.length
												? "Runner offline. Status di bawah adalah laporan terakhir."
												: "Belum ada runner terpasang."}
										</span>
										<button
											type="button"
											onClick={() => setTab("connector")}
											className={btnGhost}
										>
											Atur runner
										</button>
									</div>
								)}
								{s.connectors && !s.hasLlm && (
									<div
										role="alert"
										className="mt-4 flex items-center gap-3 rounded-xl border border-amber-400/40 bg-amber-500/10 px-5 py-4 text-sm text-amber-100"
									>
										<AlertTriangle
											className="size-5 shrink-0 text-amber-300"
											aria-hidden="true"
										/>
										Belum ada LLM terhubung. Hubungkan minimal satu supaya
										dashboard bisa dipakai.
									</div>
								)}
								<div className="mt-5 grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
									{LLMS.map((l) => {
										const c = s.conn[l.id];
										const st = s.status(l.id);
										const testing = s.busy[`test:${l.id}`];
										const leaving = s.busy[`off:${l.id}`];
										const uses = (Object.keys(s.llm) as StepKey[])
											.filter((k) => s.effLlm(k) === l.id)
											.map((k) => s.stepName[k]);
										return (
											<div
												key={l.id}
												className={`flex flex-col gap-4 rounded-xl border p-5 ${
													c
														? "border-line-strong bg-raised"
														: "border-line bg-surface"
												}`}
											>
												<div className="flex items-center gap-3">
													<Badge
														initials={l.initials}
														color={l.color}
														className="size-11 text-sm"
													/>
													<div className="min-w-0 flex-1">
														<b className="block text-base">{l.name}</b>
														<span className="text-xs text-ink-muted">
															{l.vendor}
														</span>
													</div>
												</div>
												<div className="flex flex-wrap gap-1.5">
													{!s.connectors ? (
														<Pill tone="neutral">Memuat status…</Pill>
													) : (
														<Pill
															tone={
																c ? "ok" : st?.state === "error" ? "err" : "neutral"
															}
														>
															{STATE_LABEL[st?.state ?? "unknown"]}
														</Pill>
													)}
													{c && s.def === l.id && (
														<Pill tone="accent">Default</Pill>
													)}
												</div>
												{c ? (
													<>
														<div>
															<label htmlFor={`m-${l.id}`} className={labelCls}>
																Model
															</label>
															<select
																id={`m-${l.id}`}
																value={c.model}
																onChange={(e) =>
																	s.setModel(l.id, e.target.value)
																}
																className={inputCls}
															>
																{l.models.map((mm) => (
																	<option key={mm}>{mm}</option>
																))}
															</select>
														</div>
														<div className="text-xs text-ink-muted">
															via{" "}
															<code className="rounded bg-canvas px-1.5 py-0.5 font-mono text-ink-soft">
																{l.via}
															</code>
														</div>
														<p className="text-xs text-ink-muted">
															{uses.length
																? `Dipakai di: ${uses.join(", ")}`
																: "Belum dipakai di langkah mana pun"}
														</p>
														<div className="mt-auto flex flex-wrap gap-2">
															<button
																type="button"
																disabled={testing}
																className={btnGhost}
																onClick={() => void s.testConnection(l.id)}
															>
																{testing && <Spinner />}
																{testing ? "Menguji…" : "Uji koneksi"}
															</button>
															{s.def !== l.id && (
																<button
																	type="button"
																	onClick={() => s.makeDefault(l.id)}
																	className={btnGhost}
																>
																	Jadikan default
																</button>
															)}
															<button
																type="button"
																disabled={leaving}
																onClick={() => void s.disconnect(l.id)}
																className={btnDanger}
															>
																{leaving && <Spinner />}
																Putuskan
															</button>
														</div>
													</>
												) : (
													<>
														<p className="text-sm text-ink-muted">
															Hubungkan lewat {l.via}.
															{st?.detail && st.state !== "unknown" && (
																<span className="mt-1 block text-xs">
																	{st.detail}
																</span>
															)}
														</p>
														<div className="mt-auto">
															<button
																type="button"
																onClick={() =>
																	s.openModal({ kind: "connect", id: l.id })
																}
																className={btnPrimary}
															>
																<Plug className="size-4" aria-hidden="true" />
																Hubungkan
															</button>
														</div>
													</>
												)}
											</div>
										);
									})}
								</div>
							</section>
						)}

						{tab === "connector" && (
							<section>
								<h2 className="font-display text-lg font-semibold">
									Connector
								</h2>
								<p className="mt-1 text-sm text-ink-muted">
									Runner, suara, akun media sosial lewat Tebar, dan posting
									langsung.
								</p>

								<div className="mt-5 rounded-xl border border-line bg-surface">
									<div className="flex flex-wrap items-center gap-3 border-b border-line bg-raised px-4 py-3">
										<Server className="size-4 text-ink-muted" aria-hidden="true" />
										<span className="flex-1 text-xs font-semibold text-ink-soft">
											Kreyator runner
										</span>
										<button
											type="button"
											disabled={s.busy.pair}
											onClick={() => void s.pairRunner()}
											className={btnGhost}
										>
											{s.busy.pair && <Spinner />}
											{s.runners.length ? "Pasangkan komputer lain" : "Pasangkan runner"}
										</button>
									</div>
									<p className="px-4 pt-3 text-xs text-ink-muted">
										Program kecil di komputer kamu yang menjalankan CLI (claude,
										codex, gemini) dan menyimpan kunci. Login dan kunci tidak
										pernah dikirim ke server Kreyator.
									</p>
									{!s.connectors ? (
										<p className="flex items-center gap-2 px-4 py-4 text-sm text-ink-muted">
											<Spinner />
											Memuat runner…
										</p>
									) : s.runners.length === 0 ? (
										<p className="px-4 py-4 text-sm text-ink-soft">
											Belum ada runner. Pasangkan satu supaya connector bisa
											dihubungkan.
										</p>
									) : (
										s.runners.map((r) => (
											<div
												key={r.id}
												className="flex flex-wrap items-center gap-3 px-4 py-3"
											>
												<span
													aria-hidden="true"
													className={`size-2.5 rounded-full ${r.online ? "bg-emerald-400" : "bg-ink-faint"}`}
												/>
												<div className="min-w-[160px] flex-1">
													<b className="block text-sm">{r.name}</b>
													<span className="text-xs text-ink-muted">
														{r.online ? "Online" : "Offline"} · {r.platform}
														{r.version ? ` · v${r.version}` : ""} · terakhir
														terlihat {ago(r.lastSeenAt)}
													</span>
												</div>
												<button
													type="button"
													onClick={() =>
														s.openModal({
															kind: "revoke-runner",
															id: r.id,
															name: r.name,
														})
													}
													className={btnDanger}
												>
													Cabut
												</button>
											</div>
										))
									)}
								</div>

								<div className="mt-4 grid gap-4 xl:grid-cols-2 2xl:grid-cols-3">
									{[
										{
											title: "Suara",
											rows: [
												{
													id: ELEVENLABS.id,
													name: ELEVENLABS.name,
													desc: "Suara AI untuk voice over",
													color: "#2B2B31",
													initials: "EL",
													url: "",
													comingSoon: false,
												},
											],
										},
										{
											title: "Posting media sosial",
											rows: SERVICES.map((v) => ({
												id: v.id,
												name: v.name,
												desc: "Jadwalkan & posting ke banyak platform",
												color: v.color,
												initials: v.initials,
												url: v.url ?? "",
												comingSoon: false,
											})),
										},
										{
											title: "Posting langsung per platform",
											rows: PLATFORMS.map((p) => ({
												id: p.id,
												name: p.name,
												desc: "Segera hadir",
												color: p.color,
												initials: p.initials,
												url: "",
												comingSoon: true,
											})),
										},
									].map((g) => (
										<div
											key={g.title}
											className="overflow-hidden rounded-xl border border-line bg-surface"
										>
											<div className="border-b border-line bg-raised px-4 py-3 text-xs font-semibold text-ink-soft">
												{g.title}
											</div>
											{g.rows.map((r) => (
												<div
													key={r.id}
													className={`flex flex-wrap items-center gap-3 border-t border-line px-4 py-3 first-of-type:border-t-0 ${
														r.comingSoon ? "opacity-60" : ""
													}`}
												>
													<Badge
														initials={r.initials}
														color={r.color}
														className="size-8 text-xs"
													/>
													<div className="min-w-[120px] flex-1">
														<b className="block text-sm">{r.name}</b>
														<span className="text-xs text-ink-muted">
															{r.desc}
														</span>
														{r.url && (
															<a
																href={r.url}
																target="_blank"
																rel="noreferrer"
																className="mt-0.5 block text-xs text-accent hover:underline"
															>
																{r.url.replace("https://", "")}
															</a>
														)}
													</div>
													{r.comingSoon ? (
														<Pill tone="neutral">Coming soon</Pill>
													) : !s.connectors ? (
														<Spinner />
													) : s.isConnected(r.id) ? (
														<>
															<Pill tone="ok">Terhubung</Pill>
															<button
																type="button"
																disabled={s.busy[`test:${r.id}`]}
																onClick={() => void s.testConnection(r.id)}
																className={btnGhost}
															>
																{s.busy[`test:${r.id}`] && <Spinner />}
																Uji
															</button>
															<button
																type="button"
																disabled={s.busy[`off:${r.id}`]}
																onClick={() => void s.disconnect(r.id)}
																className={btnDanger}
															>
																{s.busy[`off:${r.id}`] && <Spinner />}
																Putuskan
															</button>
														</>
													) : (
														<button
															type="button"
															onClick={() =>
																s.openModal({ kind: "connect", id: r.id })
															}
															className={btnGhost}
														>
															Hubungkan
														</button>
													)}
												</div>
											))}
										</div>
									))}
								</div>
							</section>
						)}

						{tab === "defaults" && (
							<section className="space-y-5">
								<div>
									<h2 className="font-display text-lg font-semibold">
										Default proyek
									</h2>
									<p className="mt-1 max-w-2xl text-sm text-ink-muted">
										Dipakai otomatis setiap kali kamu membuat proyek baru. Tetap
										bisa diubah per proyek.
									</p>
								</div>
								<div className="grid gap-4 md:grid-cols-2">
									<div className={cardCls}>
										<label htmlFor="defFmt" className={labelCls}>
											Format naskah
										</label>
										<select
											id="defFmt"
											value={s.defs.fmt}
											onChange={(e) =>
												s.setDefs((d) => ({ ...d, fmt: e.target.value }))
											}
											className={inputCls}
										>
											{FORMATS.map((f) => (
												<option key={f.id} value={f.id}>
													{f.big} {f.unit} · {f.name}
												</option>
											))}
										</select>
									</div>
									<div className={cardCls}>
										<label htmlFor="defVoice" className={labelCls}>
											Voice over
										</label>
										<select
											id="defVoice"
											value={s.defVoice ?? ""}
											onChange={(e) => s.setDefVoice(e.target.value || null)}
											className={inputCls}
										>
											<option value="">Tidak ada, pilih per proyek</option>
											{VO_STYLE_TEMPLATES.map((v) => (
												<option key={v.id} value={v.id} disabled={!s.eleven}>
													{v.name} · ElevenLabs
													{!s.eleven ? " (hubungkan dulu)" : ""}
												</option>
											))}
										</select>
									</div>
								</div>
								<div className={cardCls}>
									<span className={labelCls}>Gaya visual</span>
									<div className="mt-2 grid max-w-3xl grid-cols-3 gap-3 sm:grid-cols-6">
										{VIDEO_STYLE_TEMPLATES.map((t) => (
											<button
												key={t.id}
												type="button"
												aria-pressed={s.defs.tpl === t.id}
												aria-label={`Gaya default ${t.name}`}
												onClick={() => s.setDefs((d) => ({ ...d, tpl: t.id }))}
												className="cursor-pointer text-left"
											>
												<img
													src={t.previewImageUrl}
													alt=""
													width={90}
													height={160}
													loading="lazy"
													className={`aspect-[9/16] w-full rounded-lg bg-canvas object-cover ${
														s.defs.tpl === t.id
															? "outline-2 outline-offset-2 outline-accent"
															: "outline-1 outline-line"
													}`}
												/>
												<span
													className={`mt-1.5 block truncate text-[11px] ${
														s.defs.tpl === t.id ? "text-ink" : "text-ink-muted"
													}`}
												>
													{t.name}
												</span>
											</button>
										))}
									</div>
								</div>
								<div className="grid gap-4 md:grid-cols-2">
									<div className={cardCls}>
										<span className={labelCls}>Platform tujuan</span>
										<div className="mt-2 flex flex-wrap gap-2">
											{PLATFORMS.map((p) => {
												const on = s.defs.plats.includes(p.id);
												const ok = s.accounts[p.id];
												return (
													<button
														key={p.id}
														type="button"
														aria-pressed={on}
														disabled={!ok}
														title={
															ok
																? undefined
																: "Posting langsung belum tersedia (coming soon)"
														}
														onClick={() =>
															s.setDefs((d) => ({
																...d,
																plats: on
																	? d.plats.filter((x) => x !== p.id)
																	: [...d.plats, p.id],
															}))
														}
														className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border py-1 pl-1.5 pr-3 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
															on
																? "border-accent bg-accent/10 text-ink"
																: "border-line text-ink-soft hover:border-line-strong"
														}`}
													>
														<Badge
															initials={p.initials}
															color={p.color}
															className="size-6 text-[11px]"
														/>
														{p.short}
														{on && (
															<Check className="size-3.5" aria-hidden="true" />
														)}
													</button>
												);
											})}
										</div>
										<p className="mt-2 text-xs text-ink-muted">
											Platform yang belum terhubung tidak bisa dipilih.
										</p>
									</div>
									<div className={cardCls}>
										<label htmlFor="defTime" className={labelCls}>
											Jam posting default
										</label>
										<input
											id="defTime"
											type="time"
											value={s.defs.time}
											onChange={(e) =>
												s.setDefs((d) => ({ ...d, time: e.target.value }))
											}
											className={`${inputCls} [color-scheme:dark]`}
										/>
										<p className="mt-2 text-xs text-ink-muted">
											Zona waktu mengikuti profil kamu ({s.acct.tzShort}).
										</p>
									</div>
								</div>
								<div className={`${cardCls} divide-y divide-line py-1`}>
									{(
										[
											[
												"autoCaption",
												"Buat caption otomatis",
												"Caption dan hashtag dibuat begitu naskah selesai",
											],
											[
												"confirmPost",
												"Minta konfirmasi sebelum posting",
												"Video tidak akan tayang sebelum kamu menekan tombol Posting",
											],
										] as const
									).map(([k, label, desc]) => (
										<div key={k} className="flex items-center gap-4 py-3.5">
											<div className="min-w-0 flex-1">
												<b className="block text-sm">{label}</b>
												<span className="text-xs text-ink-muted">{desc}</span>
											</div>
											<Switch
												on={s.defs[k]}
												onChange={(v) => s.setDefs((d) => ({ ...d, [k]: v }))}
												label={label}
											/>
										</div>
									))}
								</div>
								<div className="flex justify-end">
									<SaveButton
										id="defaults"
										onClick={() => void s.saveDefaults()}
									/>
								</div>
							</section>
						)}

						{tab === "notif" && (
							<section className="space-y-5">
								<div>
									<h2 className="font-display text-lg font-semibold">
										Notifikasi
									</h2>
									<p className="mt-1 max-w-2xl text-sm text-ink-muted">
										Kabar lewat email atau di aplikasi.
									</p>
								</div>
								<div className="rounded-xl border border-line bg-surface p-10 text-center">
									<Bell className="mx-auto size-8 text-ink-muted" aria-hidden="true" />
									<h3 className="mt-3 font-display text-base font-semibold">
										Coming soon
									</h3>
									<p className="mx-auto mt-1 max-w-sm text-sm text-ink-muted">
										Notifikasi email dan di aplikasi belum tersedia.
									</p>
								</div>
							</section>
						)}

						{tab === "account" && (
							<section className="space-y-5">
								<div>
									<h2 className="font-display text-lg font-semibold">
										Profil &amp; akun
									</h2>
									<p className="mt-1 max-w-2xl text-sm text-ink-muted">
										Data ini dipakai untuk email notifikasi dan zona waktu
										jadwal posting.
									</p>
								</div>
								<div className={`${cardCls} flex flex-wrap items-center gap-4`}>
									{s.viewer.image ? (
										<img
											src={s.viewer.image}
											alt=""
											width={64}
											height={64}
											referrerPolicy="no-referrer"
											className="size-16 rounded-full object-cover outline-1 outline-line-strong"
										/>
									) : (
										<span className="grid size-16 place-items-center rounded-full bg-raised text-xl font-bold text-ink outline-1 outline-line-strong">
											{(s.acct.name.trim() || "?")
												.split(/\s+/)
												.map((w) => w[0])
												.join("")
												.slice(0, 2)
												.toUpperCase()}
										</span>
									)}
									<div className="min-w-0 flex-1">
										<b className="block truncate text-base">
											{s.acct.name || "Tanpa nama"}
										</b>
										<span className="text-sm text-ink-muted">
											{s.acct.email}
										</span>
									</div>
									<span className="text-xs text-ink-muted">
										Foto dari akun Google
									</span>
								</div>
								<div className={`${cardCls} grid gap-4 md:grid-cols-2`}>
									<div>
										<label htmlFor="accName" className={labelCls}>
											Nama
										</label>
										<input
											id="accName"
											value={s.acct.name}
											aria-invalid={!!s.acctErr.name}
											onChange={(e) => {
												s.setAcct((a) => ({ ...a, name: e.target.value }));
												s.setAcctErr((x) => ({ ...x, name: "" }));
											}}
											className={`${inputCls} ${s.acctErr.name ? "border-danger" : ""}`}
										/>
										{s.acctErr.name && (
											<p
												role="alert"
												className="mt-1.5 text-xs text-danger-ink"
											>
												{s.acctErr.name}
											</p>
										)}
									</div>
									<div>
										<label htmlFor="accEmail" className={labelCls}>
											Email
										</label>
										<input
											id="accEmail"
											type="email"
											value={s.acct.email}
											readOnly
											aria-describedby="accEmailHint"
											className={`${inputCls} cursor-not-allowed opacity-70`}
										/>
										<p id="accEmailHint" className="mt-1.5 text-xs text-ink-muted">
											Email mengikuti akun yang dipakai untuk masuk.
										</p>
									</div>
									<div>
										<label htmlFor="accLang" className={labelCls}>
											Bahasa tampilan
										</label>
										<select
											id="accLang"
											value={s.acct.lang}
											onChange={(e) =>
												s.setAcct((a) => ({
													...a,
													lang: e.target.value === "en" ? "en" : "id",
												}))
											}
											className={inputCls}
										>
											<option value="id">Bahasa Indonesia</option>
											<option value="en">English</option>
										</select>
									</div>
									<div>
										<label htmlFor="accTz" className={labelCls}>
											Zona waktu
										</label>
										<select
											id="accTz"
											value={s.acct.tz}
											onChange={(e) =>
												s.setAcct((a) => ({ ...a, tz: e.target.value }))
											}
											className={inputCls}
										>
											{TIMEZONES.map((t) => (
												<option key={t.id} value={t.id}>
													{t.label}
												</option>
											))}
										</select>
									</div>
								</div>
								<div className="flex justify-end">
									<SaveButton id="account" onClick={() => void s.saveAccount()} />
								</div>
								<div className="rounded-xl border border-danger/30 p-5">
									<h3 className="text-sm font-semibold text-danger-ink">
										Zona berbahaya
									</h3>
									<div className="mt-3 flex flex-wrap items-center gap-3 border-b border-line pb-3">
										<div className="min-w-[200px] flex-1">
											<b className="block text-sm">
												Keluar dari semua perangkat
											</b>
											<span className="text-xs text-ink-muted">
												Kamu perlu masuk lagi di perangkat lain.
											</span>
										</div>
										<button
											type="button"
											disabled={s.busy.signout}
											onClick={() => void s.signOutEverywhere()}
											className={btnGhost}
										>
											{s.busy.signout ? (
												<Spinner />
											) : (
												<LogOut className="size-4" aria-hidden="true" />
											)}
											Keluar
										</button>
									</div>
									<div className="mt-3 flex flex-wrap items-center gap-3">
										<div className="min-w-[200px] flex-1">
											<b className="block text-sm">Hapus akun</b>
											<span className="text-xs text-ink-muted">
												Semua proyek, VO, dan koneksi dihapus permanen.
											</span>
										</div>
										<button
											type="button"
											onClick={() => s.openModal({ kind: "delete-account" })}
											className={`${btn} border border-danger/40 text-danger-ink hover:bg-danger/10`}
										>
											<Trash2 className="size-4" aria-hidden="true" />
											Hapus akun
										</button>
									</div>
								</div>
							</section>
						)}

						{tab === "usage" && (
							<section className="space-y-5">
								<div>
									<h2 className="font-display text-lg font-semibold">
										Penggunaan
									</h2>
									<p className="mt-1 max-w-2xl text-sm text-ink-muted">
										Kuota bulan ini. Generate AI memakai login dan kunci milikmu
										lewat runner, jadi biayanya ditagih oleh penyedia
										masing-masing.
									</p>
								</div>
								<div className="rounded-xl border border-line-strong bg-raised p-5">
									<Pill tone="accent">Paket saat ini</Pill>
									<h3 className="mt-2 font-display text-xl font-bold">
										Beta gratis
									</h3>
									<p className="mt-1 text-sm text-ink-muted">
										Kuota direset setiap tanggal 1. Paket berbayar belum
										tersedia.
									</p>
								</div>
								<div className="grid gap-4 md:grid-cols-2">
									<Meter
										label="Menit render"
										used={18}
										total={60}
										unit="menit"
										hint="Video 60 detik memakai sekitar 1 menit render."
									/>
									<Meter
										label="Proses AI di server"
										used={412}
										total={500}
										unit="proses"
										hint="Preview visual dan subtitle otomatis."
									/>
									<Meter
										label="Penyimpanan VO"
										used={0}
										total={500}
										unit="MB"
										hint="Belum ada file VO milik kamu."
									/>
									<Meter
										label="Proyek"
										used={projectCount}
										total={50}
										unit="proyek"
										hint="Jumlah video di antrean produksi."
									/>
								</div>
								<p className="text-xs text-ink-muted">
									Angka menit render dan proses AI adalah data contoh.
								</p>
							</section>
						)}
					</div>
				</div>
			</div>

			{m?.kind === "connect" && (
				<ConnectDialog
					key={`connect-${m.id}`}
					id={m.id}
					badge={
						<Badge
							initials={BADGES[m.id]?.initials ?? "?"}
							color={BADGES[m.id]?.color ?? "#2B2B31"}
						/>
					}
				/>
			)}
			{m?.kind === "pair" && (
				<PairDialog
					key={`pair-${m.code}`}
					code={m.code}
					url={m.url}
					expiresAt={m.expiresAt}
				/>
			)}
			{m?.kind === "revoke-runner" && (
				<ConfirmDialog
					key={`revoke-${m.id}`}
					title={`Cabut runner "${m.name}"?`}
					body="Komputer itu tidak bisa lagi menjalankan tugas untuk akunmu. Login CLI dan kunci di komputer itu tidak dihapus."
					confirmLabel="Cabut runner"
					onCancel={s.closeModal}
					onConfirm={() => s.revokeRunner(m.id)}
				/>
			)}
			{m?.kind === "delete-account" && (
				<ConfirmDialog
					key="delete-account"
					title="Hapus akun?"
					body="Akun, workspace, proyek, settings, dan pairing runner dihapus permanen. Tindakan ini tidak bisa dibatalkan."
					confirmLabel="Hapus akun"
					onCancel={s.closeModal}
					onConfirm={s.deleteAccount}
				/>
			)}

			{s.toast && (
				<div
					role="status"
					aria-live="polite"
					className={`fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-lg border bg-surface px-4 py-2.5 text-sm shadow-lg ${TOAST_TONE[s.toast.tone]}`}
				>
					{s.toast.msg}
				</div>
			)}
		</section>
	);
}

import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";

import { ApiRequestError, api } from "../../../shared/api";
import type { PublishAccount } from "../../studio/components/PublishDialog";
import { useSettings } from "../use-settings";
import { Spinner, Switch, cardCls, inputCls, labelCls } from "./ui";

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

/**
 * "Start Automation" without stopping for approval. Approving scripts and
 * publishing are separate opt-ins; publish answers that platforms require from
 * the user (TikTok privacy, YouTube made-for-kids) are never pre-filled.
 */
export function AutomationSettings() {
	const s = useSettings();
	const d = s.defs;
	const autoPublish = !d.confirmPost;
	const [accounts, setAccounts] = useState<PublishAccount[] | null>(null);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		if (!autoPublish || accounts) return;
		api<{ accounts: PublishAccount[] }>("/api/v1/publish/accounts")
			.then((r) => setAccounts(r.accounts))
			.catch((err) =>
				setError(
					err instanceof ApiRequestError && err.code === "NOT_CONNECTED"
						? "Hubungkan Tebar di tab Connector untuk memilih akun publish otomatis."
						: err instanceof Error
							? err.message
							: "Akun Tebar gagal dimuat.",
				),
			);
	}, [autoPublish, accounts]);

	const chosen = (accounts ?? []).filter((a) => d.publishAccounts.includes(a.id));
	const tiktok = chosen.filter((a) => a.platform === "tiktok" && !a.tiktok?.publicOnly);
	const privacyOptions = [...new Set(tiktok.flatMap((a) => a.tiktok?.privacyOptions ?? []))];
	const hasYouTube = chosen.some((a) => a.platform === "youtube");
	const toggleAccount = (id: string) =>
		s.setDefs((x) => ({
			...x,
			publishAccounts: x.publishAccounts.includes(id)
				? x.publishAccounts.filter((a) => a !== id)
				: [...x.publishAccounts, id],
		}));

	return (
		<div className={`${cardCls} space-y-4`}>
			<div>
				<h3 className="font-display text-base font-semibold">Automation</h3>
				<p className="mt-0.5 text-xs text-ink-muted">
					Berlaku saat kamu menekan Start Automation: setiap langkah (naskah, storyboard, voice over,
					render, publish) berjalan sendiri sampai selesai atau sampai butuh kamu.
				</p>
			</div>

			<div className="flex items-center gap-4">
				<div className="min-w-0 flex-1">
					<b className="block text-sm">Setujui naskah otomatis</b>
					<span className="text-xs text-ink-muted">
						Naskah dari AI langsung lanjut ke storyboard tanpa menunggu persetujuanmu.
					</span>
				</div>
				<Switch
					on={d.autoApproveScript}
					onChange={(v) => s.setDefs((x) => ({ ...x, autoApproveScript: v }))}
					label="Setujui naskah otomatis"
				/>
			</div>

			<div className="border-t border-line pt-4">
				<b className="block text-sm">Publish otomatis setelah render</b>
				{!autoPublish ? (
					<p className="mt-0.5 text-xs text-ink-muted">
						Mati selama "Minta konfirmasi sebelum posting" aktif. Matikan opsi itu untuk menyalakan publish
						otomatis.
					</p>
				) : (
					<div className="mt-2 space-y-3">
						<p className="flex gap-2 rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
							<AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
							Video akan diposting ke akun sungguhan tanpa kamu tinjau. Coba dulu dengan akun atau privasi
							yang aman.
						</p>
						{error ? (
							<p className="text-xs text-danger-ink">{error}</p>
						) : !accounts ? (
							<p className="flex items-center gap-2 text-xs text-ink-muted">
								<Spinner /> Memuat akun Tebar…
							</p>
						) : (
							<fieldset>
								<legend className={labelCls}>Akun tujuan</legend>
								<div className="flex flex-wrap gap-2">
									{accounts.map((a) => (
										<label
											key={a.id}
											className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
												d.publishAccounts.includes(a.id)
													? "border-accent bg-accent/10"
													: "border-line bg-raised"
											} ${a.active ? "" : "cursor-not-allowed opacity-50"}`}
										>
											<input
												type="checkbox"
												disabled={!a.active}
												checked={d.publishAccounts.includes(a.id)}
												onChange={() => toggleAccount(a.id)}
												className="accent-accent"
											/>
											<b>{PLATFORM_LABEL[a.platform] ?? a.platform}</b>
											<span className="text-ink-muted">{a.username ? `@${a.username}` : a.name}</span>
										</label>
									))}
								</div>
							</fieldset>
						)}

						{tiktok.length > 0 && (
							<label className="block text-xs">
								<span className={labelCls}>Privasi TikTok (wajib kamu pilih)</span>
								<select
									value={d.tiktokPrivacy ?? ""}
									onChange={(e) => s.setDefs((x) => ({ ...x, tiktokPrivacy: e.target.value || null }))}
									className={inputCls}
								>
									<option value="">Belum dipilih (TikTok dilewati)</option>
									{(privacyOptions.length ? privacyOptions : Object.keys(PRIVACY_LABEL)).map((o) => (
										<option key={o} value={o}>
											{PRIVACY_LABEL[o] ?? o}
										</option>
									))}
								</select>
							</label>
						)}

						{hasYouTube && (
							<div className="text-xs">
								<span className={labelCls}>YouTube: video dibuat untuk anak-anak? (wajib kamu jawab)</span>
								<div className="flex gap-4">
									{(
										[
											[false, "Bukan untuk anak-anak"],
											[true, "Ya, untuk anak-anak"],
										] as const
									).map(([v, label]) => (
										<label key={label} className="flex cursor-pointer items-center gap-1.5">
											<input
												type="radio"
												name="auto-made-for-kids"
												checked={d.youtubeMadeForKids === v}
												onChange={() => s.setDefs((x) => ({ ...x, youtubeMadeForKids: v }))}
												className="accent-accent"
											/>
											{label}
										</label>
									))}
								</div>
								{d.youtubeMadeForKids === null && (
									<p className="mt-1 text-ink-muted">Belum dijawab: YouTube dilewati.</p>
								)}
							</div>
						)}

						<fieldset className="text-xs">
							<legend className={labelCls}>Kapan</legend>
							<div className="flex flex-wrap gap-4">
								<label className="flex cursor-pointer items-center gap-1.5">
									<input
										type="radio"
										name="auto-publish-when"
										checked={d.publishWhen === "now"}
										onChange={() => s.setDefs((x) => ({ ...x, publishWhen: "now" }))}
										className="accent-accent"
									/>
									Langsung setelah render
								</label>
								<label className="flex cursor-pointer items-center gap-1.5">
									<input
										type="radio"
										name="auto-publish-when"
										checked={d.publishWhen === "time"}
										onChange={() => s.setDefs((x) => ({ ...x, publishWhen: "time" }))}
										className="accent-accent"
									/>
									Dijadwalkan pada jam posting default ({d.time})
								</label>
							</div>
						</fieldset>
					</div>
				)}
			</div>
		</div>
	);
}

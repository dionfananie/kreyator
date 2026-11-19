import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Copy, Lock, Terminal, Trash2 } from "lucide-react";

import { CONNECTOR_INFO, connectCommand } from "../data";
import { useConnectorPolling, useSettings } from "../use-settings";
import { Spinner, btnDanger, btnGhost, btnPrimary } from "./ui";

function Shell({
	label,
	onClose,
	children,
}: {
	label: string;
	onClose: () => void;
	children: ReactNode;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	useEffect(() => {
		const d = ref.current;
		if (d && !d.open) d.showModal();
	}, []);
	return (
		<dialog
			ref={ref}
			aria-label={label}
			onClose={onClose}
			onClick={(e) => {
				if (e.target === ref.current) onClose();
			}}
			className="m-auto w-[min(34rem,calc(100vw-2rem))] rounded-xl border border-line bg-surface p-0 text-ink backdrop:bg-black/70"
		>
			{children}
		</dialog>
	);
}

function Head({ badge, title, sub }: { badge?: ReactNode; title: string; sub: string }) {
	return (
		<div className="mb-5 flex items-center gap-3">
			{badge}
			<div className="min-w-0">
				<h2 className="font-display text-lg font-semibold">{title}</h2>
				<p className="text-xs text-ink-muted">{sub}</p>
			</div>
		</div>
	);
}

const Foot = ({ children }: { children: ReactNode }) => (
	<div className="flex justify-end gap-2 border-t border-line p-4">{children}</div>
);

/** A shell command with a copy button. */
export function Command({ cmd }: { cmd: string }) {
	const [copied, setCopied] = useState(false);
	return (
		<div className="flex items-center gap-2 rounded-lg border border-line bg-canvas py-1.5 pl-3 pr-1.5">
			<Terminal className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
			<code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-xs text-ink-soft">
				{cmd}
			</code>
			<button
				type="button"
				aria-label="Salin perintah"
				onClick={() => {
					void navigator.clipboard.writeText(cmd).then(() => {
						setCopied(true);
						setTimeout(() => setCopied(false), 1500);
					});
				}}
				className={`${btnGhost} min-h-8 px-2`}
			>
				{copied ? (
					<Check className="size-4 text-emerald-400" aria-hidden="true" />
				) : (
					<Copy className="size-4" aria-hidden="true" />
				)}
			</button>
		</div>
	);
}

const Step = ({ n, children }: { n: number; children: ReactNode }) => (
	<li className="flex gap-3">
		<span className="grid size-6 shrink-0 place-items-center rounded-full bg-raised text-xs font-semibold text-ink-soft outline-1 outline-line">
			{n}
		</span>
		<div className="min-w-0 flex-1 space-y-2 text-sm text-ink-soft">{children}</div>
	</li>
);

/** Connect one provider through the runner. Closes itself once the runner reports it ready. */
export function ConnectDialog({ id, badge }: { id: string; badge: ReactNode }) {
	const s = useSettings();
	useConnectorPolling(2_000);
	const info = CONNECTOR_INFO[id];
	const st = s.status(id);
	const done = st?.state === "connected";
	const closed = useRef(false);

	useEffect(() => {
		if (done && !closed.current) {
			closed.current = true;
			s.closeModal();
			s.say(`${info.name} terhubung lewat ${info.via}`);
		}
	}, [done, info, s]);

	const noRunner = s.connectors !== null && s.runners.length === 0;

	return (
		<Shell label={`Hubungkan ${info.name}`} onClose={s.closeModal}>
			<div className="p-6">
				<Head
					badge={badge}
					title={`Hubungkan ${info.name}`}
					sub={info.method === "cli" ? `Lewat ${info.via} di komputer kamu` : `Lewat ${info.via}`}
				/>
				{noRunner ? (
					<div className="space-y-3 text-sm text-ink-soft">
						<p>
							Connector berjalan lewat Kreyator runner di komputer kamu. Pasangkan
							runner dulu.
						</p>
						<button
							type="button"
							className={btnPrimary}
							onClick={() => {
								s.closeModal();
								s.setTab("connector");
								void s.pairRunner();
							}}
						>
							Pasangkan runner
						</button>
					</div>
				) : (
					<ol className="space-y-4">
						<Step n={1}>
							<p>Di terminal, dari folder kreyator, jalankan:</p>
							<Command cmd={connectCommand(id)} />
							<p className="text-xs text-ink-muted">
								{info.method === "cli"
									? `Kalau belum login, ${info.via} membuka halaman login ${info.name}. Pakai akun langgananmu sendiri.`
									: "Runner meminta kunci (tidak ditampilkan), mengujinya, lalu menyimpannya hanya di komputer itu."}
								{info.keyUrl && (
									<>
										{" "}
										<a
											href={info.keyUrl}
											target="_blank"
											rel="noreferrer"
											className="text-accent hover:underline"
										>
											Ambil kunci
										</a>
									</>
								)}
							</p>
						</Step>
						<Step n={2}>
							<p>Pastikan runner jalan:</p>
							<Command cmd="npm run runner -- start" />
						</Step>
					</ol>
				)}
				{!noRunner && (
					<p
						role="status"
						className="mt-5 flex items-center gap-2 rounded-lg bg-raised px-3 py-2 text-xs text-ink-muted"
					>
						{s.runnerOnline ? (
							<>
								<Spinner />
								Menunggu runner melaporkan {info.name} terhubung…
								{st?.detail && st.state !== "unknown" ? ` (${st.detail})` : ""}
							</>
						) : (
							<>
								<span className="size-2 rounded-full bg-amber-400" aria-hidden="true" />
								Runner offline. Jalankan perintah langkah 2.
							</>
						)}
					</p>
				)}
				<p className="mt-4 flex items-start gap-2 text-xs text-ink-muted">
					<Lock className="mt-px size-3.5 shrink-0" aria-hidden="true" />
					Login dan kunci tetap di komputer kamu. Server Kreyator hanya menerima status
					dan hasil.
				</p>
			</div>
			<Foot>
				<button type="button" onClick={s.closeModal} className={btnGhost}>
					Tutup
				</button>
			</Foot>
		</Shell>
	);
}

/** Shows a one-time pairing code and waits until a runner appears. */
export function PairDialog({
	code,
	url,
	expiresAt,
}: {
	code: string;
	url: string;
	expiresAt: number;
}) {
	const s = useSettings();
	useConnectorPolling(2_000);
	const startCount = useRef<number | null>(null);
	const [now, setNow] = useState(Date.now());

	useEffect(() => {
		const t = setInterval(() => setNow(Date.now()), 1_000);
		return () => clearInterval(t);
	}, []);

	const count = s.connectors?.runners.length ?? null;
	if (startCount.current === null && count !== null) startCount.current = count;
	const paired = count !== null && startCount.current !== null && count > startCount.current;

	useEffect(() => {
		if (paired) {
			s.closeModal();
			s.say("Runner terpasang. Sekarang hubungkan connector.");
		}
	}, [paired, s]);

	const left = Math.max(0, Math.round((expiresAt - now) / 1000));
	const mm = String(Math.floor(left / 60));
	const ss = String(left % 60).padStart(2, "0");

	return (
		<Shell label="Pasangkan runner" onClose={s.closeModal}>
			<div className="p-6">
				<Head
					title="Pasangkan Kreyator runner"
					sub="Runner menjalankan CLI dan menyimpan kunci di komputer kamu"
				/>
				<ol className="space-y-4">
					<Step n={1}>
						<p>Di terminal, dari folder kreyator, jalankan:</p>
						<Command cmd={`npm run runner -- pair ${code} --url ${url}`} />
						<p className="text-xs text-ink-muted">
							{left > 0 ? `Kode berlaku ${mm}:${ss} lagi, sekali pakai.` : "Kode kedaluwarsa. Tutup lalu buat kode baru."}
						</p>
					</Step>
					<Step n={2}>
						<p>Lalu jalankan runner dan biarkan terminalnya terbuka:</p>
						<Command cmd="npm run runner -- start" />
					</Step>
				</ol>
				<p
					role="status"
					className="mt-5 flex items-center gap-2 rounded-lg bg-raised px-3 py-2 text-xs text-ink-muted"
				>
					<Spinner />
					Menunggu runner terpasang…
				</p>
			</div>
			<Foot>
				<button type="button" onClick={s.closeModal} className={btnGhost}>
					Tutup
				</button>
			</Foot>
		</Shell>
	);
}

export function ConfirmDialog({
	title,
	body,
	confirmLabel,
	onConfirm,
	onCancel,
}: {
	title: string;
	body: string;
	confirmLabel: string;
	onConfirm: () => Promise<void> | void;
	onCancel: () => void;
}) {
	const [busy, setBusy] = useState(false);
	return (
		<Shell label={title} onClose={onCancel}>
			<div className="p-6">
				<div className="mb-4 grid size-11 place-items-center rounded-lg bg-danger/10 text-danger-ink">
					<Trash2 className="size-5" aria-hidden="true" />
				</div>
				<h2 className="font-display text-lg font-semibold">{title}</h2>
				<p className="mt-1 text-sm text-ink-muted">{body}</p>
			</div>
			<Foot>
				<button type="button" onClick={onCancel} className={btnGhost}>
					Batal
				</button>
				<button
					type="button"
					disabled={busy}
					onClick={async () => {
						setBusy(true);
						try {
							await onConfirm();
						} finally {
							setBusy(false);
						}
					}}
					className={`${btnDanger} border border-danger/40 font-semibold`}
				>
					{busy && <Spinner />}
					{busy ? "Memproses…" : confirmLabel}
				</button>
			</Foot>
		</Shell>
	);
}

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Lock, Trash2 } from "lucide-react";

import { CONNECTOR_INFO } from "../data";
import { useSettings } from "../use-settings";
import { Spinner, btnDanger, btnGhost, btnPrimary, inputCls, labelCls } from "./ui";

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

/**
 * Connect a connector that needs the user's own key (Tebar). The key is sent
 * once, verified with a real call, stored encrypted, and never shown again.
 */
export function ConnectDialog({ id, badge }: { id: string; badge: ReactNode }) {
	const s = useSettings();
	const info = CONNECTOR_INFO[id];
	const [key, setKey] = useState("");
	const busy = Boolean(s.busy[`on:${id}`]);

	return (
		<Shell label={`Hubungkan ${info.name}`} onClose={s.closeModal}>
			<form
				onSubmit={(e) => {
					e.preventDefault();
					if (key.trim().length >= 8) void s.connect(id, key.trim());
				}}
			>
				<div className="p-6">
					<Head badge={badge} title={`Hubungkan ${info.name}`} sub={`Pakai ${info.via}`} />
					<label htmlFor="connector-key" className={labelCls}>
						Kunci API {info.name}
					</label>
					<input
						id="connector-key"
						type="password"
						autoComplete="off"
						spellCheck={false}
						value={key}
						onChange={(e) => setKey(e.target.value)}
						className={inputCls}
					/>
					<p className="mt-2 text-xs text-ink-muted">
						Kunci diuji dengan satu panggilan sungguhan sebelum disimpan.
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
					<p className="mt-4 flex items-start gap-2 text-xs text-ink-muted">
						<Lock className="mt-px size-3.5 shrink-0" aria-hidden="true" />
						Kunci disimpan terenkripsi di server Kreyator dan tidak pernah dikirim balik ke
						browser. Kamu bisa menghapusnya kapan saja dengan Putuskan.
					</p>
				</div>
				<Foot>
					<button type="button" onClick={s.closeModal} className={btnGhost}>
						Batal
					</button>
					<button
						type="submit"
						disabled={busy || key.trim().length < 8}
						className={btnPrimary}
					>
						{busy && <Spinner />}
						{busy ? "Menguji…" : "Hubungkan"}
					</button>
				</Foot>
			</form>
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

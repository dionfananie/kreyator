import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";

export const labelCls = "mb-1.5 block text-xs font-medium text-ink-soft";
export const inputCls =
	"w-full rounded-lg border border-line bg-raised px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none";
export const cardCls = "rounded-xl border border-line bg-surface p-4";
export const btn =
	"inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg px-3.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50";
export const btnPrimary = `${btn} bg-accent-strong font-semibold text-white hover:bg-accent-deep`;
export const btnGhost = `${btn} border border-line bg-raised text-ink-soft hover:border-line-strong hover:text-ink`;
export const btnDanger = `${btn} text-danger-ink hover:bg-danger/10`;

export function Spinner() {
	return <Loader2 className="size-4 animate-spin" aria-hidden="true" />;
}

export function Badge({
	initials,
	color,
	className = "size-10 text-sm",
}: {
	initials: string;
	color: string;
	className?: string;
}) {
	return (
		<span
			aria-hidden="true"
			style={{ backgroundColor: color }}
			className={`grid shrink-0 place-items-center rounded-lg font-semibold text-white ${className}`}
		>
			{initials}
		</span>
	);
}

const PILL: Record<string, string> = {
	neutral: "border-line text-ink-muted",
	ok: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
	err: "border-danger/40 bg-danger/10 text-danger-ink",
	accent: "border-accent/40 bg-accent/10 text-ink",
};

export function Pill({
	tone = "neutral",
	children,
}: {
	tone?: keyof typeof PILL;
	children: ReactNode;
}) {
	return (
		<span
			className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${PILL[tone]}`}
		>
			{children}
		</span>
	);
}

export function Switch({
	on,
	onChange,
	label,
}: {
	on: boolean;
	onChange: (v: boolean) => void;
	label: string;
}) {
	return (
		<button
			type="button"
			role="switch"
			aria-checked={on}
			aria-label={label}
			onClick={() => onChange(!on)}
			className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border transition-colors ${
				on ? "border-accent bg-accent-strong" : "border-line-strong bg-raised"
			}`}
		>
			<span
				className={`absolute top-0.5 size-4.5 rounded-full bg-white transition-all ${
					on ? "left-[1.35rem]" : "left-0.5"
				}`}
			/>
		</button>
	);
}

export function Meter({
	label,
	used,
	total,
	unit,
	hint,
}: {
	label: string;
	used: number;
	total: number;
	unit: string;
	hint?: string;
}) {
	const pct = Math.min(100, Math.round((used / total) * 100));
	const bar =
		pct >= 90 ? "bg-danger" : pct >= 75 ? "bg-amber-500" : "bg-ink-muted";
	return (
		<div className={cardCls}>
			<div className="flex items-baseline justify-between gap-2">
				<span className="text-sm font-medium text-ink">{label}</span>
				<span className="font-mono text-xs tabular-nums text-ink-muted">
					{used.toLocaleString("id-ID")} / {total.toLocaleString("id-ID")}{" "}
					{unit}
				</span>
			</div>
			<div
				className="mt-3 h-1.5 overflow-hidden rounded-full bg-line"
				role="progressbar"
				aria-label={label}
				aria-valuenow={pct}
				aria-valuemin={0}
				aria-valuemax={100}
			>
				<div
					className={`h-full rounded-full ${bar}`}
					style={{ width: `${used > 0 ? Math.max(pct, 1.5) : 0}%` }}
				/>
			</div>
			<p
				className={`mt-2 text-xs ${pct >= 75 ? "text-amber-300" : "text-ink-muted"}`}
			>
				{pct >= 75 ? `Sudah terpakai ${pct}%. ` : ""}
				{hint}
			</p>
		</div>
	);
}

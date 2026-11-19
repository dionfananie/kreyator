import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";

import { useSettings } from "../../settings/use-settings";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
];

const pad = (n: number) => String(n).padStart(2, "0");
const toYmd = (d: Date) =>
	`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function parseLocal(iso: string): { date: Date; time: string } {
	const [ymd, hm = "09:00"] = iso.split("T");
	const [y, m, d] = ymd.split("-").map(Number);
	return { date: new Date(y, m - 1, d), time: hm.slice(0, 5) };
}

// Fixed-format label so server and client render the same text.
export function formatSchedule(iso: string): string {
	if (!iso) return "Pick date";
	const { date, time } = parseLocal(iso);
	return `${WEEKDAYS[(date.getDay() + 6) % 7]}, ${date.getDate()} ${MONTHS[date.getMonth()].slice(0, 3)} · ${time}`;
}

interface ScheduleDialogProps {
	title: string;
	initial: string;
	onApply: (iso: string) => void;
	onClose: () => void;
}

export function ScheduleDialog({
	title,
	initial,
	onApply,
	onClose,
}: ScheduleDialogProps) {
	const { defs, acct } = useSettings();
	const dialogRef = useRef<HTMLDialogElement>(null);
	const gridRef = useRef<HTMLDivElement>(null);
	const start = useMemo(() => parseLocal(initial), [initial]);
	const today = useMemo(() => {
		const t = new Date();
		return new Date(t.getFullYear(), t.getMonth(), t.getDate());
	}, []);

	const [picked, setPicked] = useState<Date>(start.date);
	const [time, setTime] = useState(start.time || defs.time);
	const [view, setView] = useState({
		y: start.date.getFullYear(),
		m: start.date.getMonth(),
	});
	const [error, setError] = useState("");

	useEffect(() => {
		const d = dialogRef.current;
		if (d && !d.open) d.showModal();
	}, []);

	const cells = useMemo(() => {
		const first = new Date(view.y, view.m, 1);
		const lead = (first.getDay() + 6) % 7;
		const days = new Date(view.y, view.m + 1, 0).getDate();
		return [
			...Array.from({ length: lead }, () => null),
			...Array.from(
				{ length: days },
				(_, i) => new Date(view.y, view.m, i + 1),
			),
		];
	}, [view]);

	const shiftMonth = (delta: number) =>
		setView((v) => {
			const d = new Date(v.y, v.m + delta, 1);
			return { y: d.getFullYear(), m: d.getMonth() };
		});

	const pick = (d: Date) => {
		setPicked(d);
		setError("");
	};

	const onGridKey = (e: React.KeyboardEvent) => {
		const step =
			e.key === "ArrowLeft"
				? -1
				: e.key === "ArrowRight"
					? 1
					: e.key === "ArrowUp"
						? -7
						: e.key === "ArrowDown"
							? 7
							: 0;
		if (!step) return;
		e.preventDefault();
		const next = new Date(
			picked.getFullYear(),
			picked.getMonth(),
			picked.getDate() + step,
		);
		if (next < today) return;
		setPicked(next);
		setView({ y: next.getFullYear(), m: next.getMonth() });
		requestAnimationFrame(() =>
			gridRef.current
				?.querySelector<HTMLButtonElement>(`[data-ymd="${toYmd(next)}"]`)
				?.focus(),
		);
	};

	const quick = (offsetDays: number, hm: string) => {
		const d = new Date(
			today.getFullYear(),
			today.getMonth(),
			today.getDate() + offsetDays,
		);
		setPicked(d);
		setView({ y: d.getFullYear(), m: d.getMonth() });
		setTime(hm);
		setError("");
	};
	const toSaturday = (6 - today.getDay() + 7) % 7 || 7;

	const apply = () => {
		const [h, mi] = time.split(":").map(Number);
		const at = new Date(
			picked.getFullYear(),
			picked.getMonth(),
			picked.getDate(),
			h,
			mi,
		);
		if (Number.isNaN(at.getTime()) || !time) {
			setError("Enter a posting time.");
			return;
		}
		if (at.getTime() <= Date.now()) {
			setError("Pick a date and time in the future.");
			return;
		}
		onApply(`${toYmd(picked)}T${time}`);
	};

	const monthLabel = `${MONTHS[view.m]} ${view.y}`;

	return (
		<dialog
			ref={dialogRef}
			onClose={onClose}
			onClick={(e) => {
				if (e.target === dialogRef.current) onClose();
			}}
			aria-labelledby="schedule-title"
			className="m-auto w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-line bg-surface p-0 text-ink backdrop:bg-black/70"
		>
			<div className="border-b border-line p-4">
				<h2
					id="schedule-title"
					className="flex items-center gap-2 font-display text-base font-semibold"
				>
					<CalendarDays className="size-4 text-accent" aria-hidden="true" />
					{title}
				</h2>
				<p className="mt-0.5 text-xs text-ink-muted">
					Times use your profile time zone ({acct.tzShort}).
				</p>
			</div>

			<div className="p-4">
				<div className="mb-2 flex items-center justify-between">
					<button
						type="button"
						onClick={() => shiftMonth(-1)}
						aria-label="Previous month"
						disabled={
							view.y === today.getFullYear() && view.m <= today.getMonth()
						}
						className="inline-flex size-10 cursor-pointer items-center justify-center rounded-lg border border-line bg-raised text-ink-soft hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
					>
						<ChevronLeft className="size-4" aria-hidden="true" />
					</button>
					<span aria-live="polite" className="text-sm font-semibold">
						{monthLabel}
					</span>
					<button
						type="button"
						onClick={() => shiftMonth(1)}
						aria-label="Next month"
						className="inline-flex size-10 cursor-pointer items-center justify-center rounded-lg border border-line bg-raised text-ink-soft hover:text-ink"
					>
						<ChevronRight className="size-4" aria-hidden="true" />
					</button>
				</div>

				<div
					role="group"
					aria-label={monthLabel}
					ref={gridRef}
					onKeyDown={onGridKey}
				>
					<div
						aria-hidden="true"
						className="grid grid-cols-7 text-center text-[11px] text-ink-muted"
					>
						{WEEKDAYS.map((w) => (
							<span key={w} className="py-1">
								{w}
							</span>
						))}
					</div>
					<div className="grid grid-cols-7 gap-y-1">
						{cells.map((d, i) => {
							if (!d) return <span key={`b${i}`} />;
							const past = d < today;
							const sel = toYmd(d) === toYmd(picked);
							const isToday = toYmd(d) === toYmd(today);
							return (
								<button
									key={toYmd(d)}
									type="button"
									data-ymd={toYmd(d)}
									disabled={past}
									aria-pressed={sel}
									aria-current={isToday ? "date" : undefined}
									aria-label={`${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`}
									tabIndex={sel ? 0 : -1}
									onClick={() => pick(d)}
									className={`mx-auto size-10 cursor-pointer rounded-lg text-sm tabular-nums transition-colors disabled:cursor-not-allowed disabled:text-ink-faint/50 ${
										sel
											? "bg-accent-strong font-semibold text-white"
											: isToday
												? "border border-line-strong text-ink hover:bg-raised"
												: "text-ink-soft hover:bg-raised"
									}`}
								>
									{d.getDate()}
								</button>
							);
						})}
					</div>
				</div>

				<div className="mt-4 flex flex-wrap gap-1.5">
					{(
						[
							[0, "19:00", "Today 19:00"],
							[1, "12:00", "Tomorrow 12:00"],
							[toSaturday, "09:00", "Saturday 09:00"],
						] as const
					).map(([off, hm, label]) => (
						<button
							key={label}
							type="button"
							onClick={() => quick(off, hm)}
							className="min-h-9 cursor-pointer rounded-lg border border-line bg-raised px-2.5 text-xs text-ink-soft hover:border-line-strong hover:text-ink"
						>
							{label}
						</button>
					))}
				</div>

				<label
					htmlFor="schedule-time"
					className="mt-4 mb-1.5 block text-xs font-medium text-ink-soft"
				>
					Posting time
				</label>
				<input
					id="schedule-time"
					type="time"
					value={time}
					onChange={(e) => {
						setTime(e.target.value);
						setError("");
					}}
					className="w-full rounded-lg border border-line bg-raised px-3 py-2 text-sm text-ink [color-scheme:dark] focus:border-accent focus:outline-none"
				/>

				{error && (
					<p role="alert" className="mt-3 text-xs text-danger-ink">
						{error}
					</p>
				)}
			</div>

			<div className="flex items-center justify-between gap-2 border-t border-line p-4">
				<span className="text-xs text-ink-muted tabular-nums">
					{formatSchedule(`${toYmd(picked)}T${time || "00:00"}`)}
				</span>
				<div className="flex gap-2">
					<button
						type="button"
						onClick={onClose}
						className="min-h-10 cursor-pointer rounded-lg border border-line bg-raised px-3.5 text-sm text-ink-soft hover:border-line-strong"
					>
						Cancel
					</button>
					<button
						type="button"
						onClick={apply}
						className="min-h-10 cursor-pointer rounded-lg bg-accent-strong px-3.5 text-sm font-semibold text-white hover:bg-accent-deep"
					>
						Set schedule
					</button>
				</div>
			</div>
		</dialog>
	);
}

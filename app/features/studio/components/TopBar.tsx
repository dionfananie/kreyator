import { NavLink } from "react-router";

const LIVE_VIEWS = [
	{ to: "/ideas", label: "Idea Generator", end: false },
	{ to: "/", label: "Workflow Overview", end: true },
	{ to: "/review", label: "Content Review", end: false },
	{ to: "/settings", label: "Settings", end: false },
] as const;

const PLANNED_VIEWS = ["Batch Publish"] as const;

export function TopBar() {
	return (
		<header className="shrink-0 border-b border-line bg-canvas px-4 sm:px-5">
			<div className="mx-auto flex min-h-14 max-w-[1380px] flex-wrap items-center gap-x-8 gap-y-0">
				<span className="whitespace-nowrap py-3 font-display text-lg font-bold tracking-tight text-ink">
					Kreyator
				</span>

				<nav
					aria-label="Workflow"
					className="-mb-px flex items-center gap-6 overflow-x-auto"
				>
					{LIVE_VIEWS.map((view) => (
						<NavLink
							key={view.to}
							to={view.to}
							end={view.end}
							className={({ isActive }) =>
								`relative flex min-h-11 shrink-0 items-center whitespace-nowrap text-sm font-medium transition-colors ${
									isActive ? "text-ink" : "text-ink-muted hover:text-ink"
								}`
							}
						>
							{({ isActive }) => (
								<>
									{view.label}
									{isActive && (
										<span
											aria-hidden="true"
											className="absolute inset-x-0 bottom-0 h-0.5 bg-accent"
										/>
									)}
								</>
							)}
						</NavLink>
					))}
					{PLANNED_VIEWS.map((label) => (
						<span
							key={label}
							aria-disabled="true"
							className="flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap text-sm font-medium text-ink-faint"
						>
							{label}
							<span className="rounded border border-line px-1.5 py-0.5 text-[11px] font-normal">
								Soon
							</span>
						</span>
					))}
				</nav>
			</div>
		</header>
	);
}

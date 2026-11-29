// The publication shape the API and the studio feed return. Kept apart from
// publish.ts so the content repository can use it without an import cycle.

export interface PublicationTargetView {
	accountId: string;
	platform: string;
	name: string;
	status: string;
	permalink: string | null;
	errorCode: string | null;
	errorMessage: string | null;
}

export function publicationView(row: Record<string, string | number | null>) {
	let targets: PublicationTargetView[] = [];
	try {
		targets = JSON.parse(String(row.targets ?? "[]")) as PublicationTargetView[];
	} catch {
		targets = [];
	}
	return {
		id: String(row.id),
		mode: row.mode as "now" | "schedule",
		scheduledAt: (row.scheduled_at as string | null) ?? null,
		status: String(row.status),
		targets,
		errorCode: (row.error_code as string | null) ?? null,
		errorMessage: (row.error_message as string | null) ?? null,
		createdAt: Number(row.created_at),
	};
}

export type PublicationView = ReturnType<typeof publicationView>;

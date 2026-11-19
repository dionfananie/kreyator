import { newId } from "../crypto";

/**
 * Makes sure the user has a personal workspace and a settings row.
 * Safe to call on every request: it only writes when something is missing.
 */
export async function ensureWorkspace(
	db: D1Database,
	user: { id: string; name: string },
): Promise<string> {
	const existing = await db
		.prepare(
			"select workspace_id from workspace_members where user_id = ? order by created_at limit 1",
		)
		.bind(user.id)
		.first<{ workspace_id: string }>();
	if (existing) return existing.workspace_id;

	const id = newId();
	const now = Date.now();
	const name = user.name.trim() ? `Workspace ${user.name.trim()}` : "Workspace";
	await db.batch([
		db
			.prepare(
				"insert into workspaces (id, name, owner_user_id, created_at) values (?, ?, ?, ?)",
			)
			.bind(id, name, user.id, now),
		db
			.prepare(
				"insert into workspace_members (workspace_id, user_id, role, created_at) values (?, ?, 'owner', ?)",
			)
			.bind(id, user.id, now),
		db
			.prepare(
				"insert or ignore into user_settings (user_id, updated_at) values (?, ?)",
			)
			.bind(user.id, now),
	]);
	return id;
}

export async function getWorkspace(db: D1Database, workspaceId: string) {
	return db
		.prepare("select id, name, created_at from workspaces where id = ?")
		.bind(workspaceId)
		.first<{ id: string; name: string; created_at: number }>();
}

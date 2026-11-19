-- App tables for Phase 1. Times are Unix epoch milliseconds (UTC).
-- Every row is reachable from a user or a workspace the user belongs to.

create table workspaces (
	id text primary key,
	name text not null,
	owner_user_id text not null references "user" (id) on delete cascade,
	created_at integer not null
);

create table workspace_members (
	workspace_id text not null references workspaces (id) on delete cascade,
	user_id text not null references "user" (id) on delete cascade,
	role text not null check (role in ('owner', 'editor', 'viewer')),
	created_at integer not null,
	primary key (workspace_id, user_id)
);
create index workspace_members_user_idx on workspace_members (user_id);

create table channels (
	id text primary key,
	workspace_id text not null references workspaces (id) on delete cascade,
	name text not null,
	created_at integer not null
);
create index channels_workspace_idx on channels (workspace_id);

create table projects (
	id text primary key,
	workspace_id text not null references workspaces (id) on delete cascade,
	channel_id text references channels (id) on delete set null,
	title text not null,
	status text not null default 'draft'
		check (status in ('draft', 'in_progress', 'scheduled', 'published', 'failed')),
	revision integer not null default 1,
	created_at integer not null,
	updated_at integer not null
);
create index projects_workspace_idx on projects (workspace_id, updated_at desc);

create table user_settings (
	user_id text primary key references "user" (id) on delete cascade,
	timezone text not null default 'Asia/Jakarta',
	lang text not null default 'id',
	llm_prefs text not null default '{}',
	project_defaults text not null default '{}',
	revision integer not null default 1,
	updated_at integer not null
);

create table runner_pairings (
	code_hash text primary key,
	user_id text not null references "user" (id) on delete cascade,
	expires_at integer not null,
	used_at integer
);

create table runners (
	id text primary key,
	user_id text not null references "user" (id) on delete cascade,
	name text not null,
	platform text not null,
	version text,
	token_hash text not null unique,
	created_at integer not null,
	last_seen_at integer,
	revoked_at integer
);
create index runners_user_idx on runners (user_id);

create table connector_status (
	user_id text not null references "user" (id) on delete cascade,
	provider text not null,
	state text not null check (state in ('connected', 'not_installed', 'signed_out', 'error')),
	method text not null check (method in ('cli', 'key')),
	detail text,
	runner_id text references runners (id) on delete set null,
	checked_at integer not null,
	primary key (user_id, provider)
);

create table runner_jobs (
	id text primary key,
	user_id text not null references "user" (id) on delete cascade,
	runner_id text references runners (id) on delete set null,
	kind text not null check (kind in ('connector.test', 'connector.disconnect')),
	payload text not null default '{}',
	state text not null default 'queued'
		check (state in ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
	result text,
	error_code text,
	error_message text,
	attempts integer not null default 0,
	created_at integer not null,
	updated_at integer not null
);
create index runner_jobs_queue_idx on runner_jobs (user_id, state, created_at);

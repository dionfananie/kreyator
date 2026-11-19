-- Content pipeline (Content OS architecture mapped onto Kreyator).
--   Content OS "Project" -> channels   (a content project or channel)
--   Content OS "Content" -> projects   (one video; `stage` is the pipeline status)
-- Times are Unix epoch milliseconds (UTC).

alter table channels add column description text not null default '';
alter table channels add column platform text not null default 'tiktok';
alter table channels add column content_style text not null default '';
alter table channels add column updated_at integer not null default 0;

create table content_batches (
	id text primary key,
	workspace_id text not null references workspaces (id) on delete cascade,
	channel_id text not null references channels (id) on delete cascade,
	name text not null,
	total_items integer not null default 0,
	status text not null default 'draft'
		check (status in ('draft', 'generating', 'ready', 'failed')),
	created_at integer not null,
	updated_at integer not null
);
create index content_batches_channel_idx on content_batches (channel_id, created_at desc);

alter table projects add column batch_id text references content_batches (id) on delete set null;
alter table projects add column topic text not null default '';
alter table projects add column stage text not null default 'draft';
alter table projects add column failed_stage text;
create index projects_batch_idx on projects (batch_id);
create index projects_channel_stage_idx on projects (channel_id, stage);

create table scripts (
	id text primary key,
	content_id text not null references projects (id) on delete cascade,
	version integer not null,
	hook text not null default '',
	body text not null default '',
	cta text not null default '',
	status text not null default 'draft'
		check (status in ('draft', 'approved', 'superseded')),
	created_at integer not null,
	unique (content_id, version)
);

create table assets (
	id text primary key,
	content_id text not null references projects (id) on delete cascade,
	type text not null check (type in ('storyboard', 'image', 'audio', 'video', 'subtitle', 'thumbnail')),
	storage_key text,
	provider text,
	metadata text not null default '{}',
	created_at integer not null
);
create index assets_content_idx on assets (content_id, type);

create table production_jobs (
	id text primary key,
	workspace_id text not null references workspaces (id) on delete cascade,
	content_id text references projects (id) on delete cascade,
	batch_id text references content_batches (id) on delete cascade,
	kind text not null check (kind in ('ideas', 'script', 'storyboard')),
	workflow_id text,
	status text not null default 'queued'
		check (status in ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
	error_code text,
	error_message text,
	started_at integer,
	completed_at integer,
	created_at integer not null
);
create index production_jobs_content_idx on production_jobs (content_id, created_at desc);
create index production_jobs_batch_idx on production_jobs (batch_id, created_at desc);

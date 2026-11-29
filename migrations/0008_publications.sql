-- Publishing through Tebar. One publication per publish action: the rendered
-- MP4 is uploaded to Tebar once and posted to the chosen accounts, now or at
-- a scheduled time. Per-account results (status, permalink, error) are kept
-- as Tebar reports them in `targets`.

create table publications (
	id text primary key,
	workspace_id text not null references workspaces (id) on delete cascade,
	content_id text not null references projects (id) on delete cascade,
	provider text not null default 'tebar',
	mode text not null check (mode in ('now', 'schedule')),
	scheduled_at text,
	caption text not null default '',
	request text not null default '{}',
	status text not null default 'queued'
		check (status in ('queued', 'uploading', 'scheduled', 'publishing', 'published', 'partial', 'failed', 'canceled')),
	provider_post_id text,
	provider_media_id text,
	targets text not null default '[]',
	error_code text,
	error_message text,
	created_at integer not null,
	updated_at integer not null
);
create index publications_content_idx on publications (content_id, created_at desc);

-- 'publish' joins the job kinds (same table rebuild as 0007).
create table production_jobs_new (
	id text primary key,
	workspace_id text not null references workspaces (id) on delete cascade,
	content_id text references projects (id) on delete cascade,
	batch_id text references content_batches (id) on delete cascade,
	kind text not null check (kind in ('ideas', 'script', 'storyboard', 'render', 'publish')),
	workflow_id text,
	status text not null default 'queued'
		check (status in ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
	error_code text,
	error_message text,
	started_at integer,
	completed_at integer,
	created_at integer not null
);

insert into production_jobs_new
	select id, workspace_id, content_id, batch_id, kind, workflow_id, status,
		error_code, error_message, started_at, completed_at, created_at
	from production_jobs;

drop table production_jobs;
alter table production_jobs_new rename to production_jobs;

create index production_jobs_content_idx on production_jobs (content_id, created_at desc);
create index production_jobs_batch_idx on production_jobs (batch_id, created_at desc);

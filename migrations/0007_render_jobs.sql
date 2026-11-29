-- Render jobs. SQLite cannot change a CHECK constraint in place, so the
-- production_jobs table is rebuilt with 'render' added to the allowed kinds.
-- No other table references production_jobs.

create table production_jobs_new (
	id text primary key,
	workspace_id text not null references workspaces (id) on delete cascade,
	content_id text references projects (id) on delete cascade,
	batch_id text references content_batches (id) on delete cascade,
	kind text not null check (kind in ('ideas', 'script', 'storyboard', 'render')),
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

-- Voice over jobs. The job kind is now checked in code (server/pipeline.ts)
-- instead of a CHECK constraint, so new kinds no longer need a table rebuild.
-- This is the last rebuild; params (0009) is carried over.

create table production_jobs_new (
	id text primary key,
	workspace_id text not null references workspaces (id) on delete cascade,
	content_id text references projects (id) on delete cascade,
	batch_id text references content_batches (id) on delete cascade,
	kind text not null,
	workflow_id text,
	status text not null default 'queued'
		check (status in ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
	error_code text,
	error_message text,
	started_at integer,
	completed_at integer,
	created_at integer not null,
	params text not null default '{}'
);

insert into production_jobs_new
	select id, workspace_id, content_id, batch_id, kind, workflow_id, status,
		error_code, error_message, started_at, completed_at, created_at, params
	from production_jobs;

drop table production_jobs;
alter table production_jobs_new rename to production_jobs;

create index production_jobs_content_idx on production_jobs (content_id, created_at desc);
create index production_jobs_batch_idx on production_jobs (batch_id, created_at desc);
create index production_jobs_queue_idx on production_jobs (workspace_id, status, created_at);

-- Jobs run one at a time per workspace (script, storyboard, render), so bulk
-- automation no longer fights over the render machine. A queued job keeps the
-- parameters it was started with until its turn comes.
alter table production_jobs add column params text not null default '{}';
create index production_jobs_queue_idx on production_jobs (workspace_id, status, created_at);

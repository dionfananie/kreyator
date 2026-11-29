-- Video templates the user adds from a skill (uploaded files or a GitHub repo).
-- Built-in templates live in code (app/features/studio/presets.ts). Only the
-- skill's text is kept, as instructions for the AI; its code is never run.
create table video_templates (
	id text primary key,
	workspace_id text not null references workspaces (id) on delete cascade,
	name text not null,
	description text not null default '',
	-- render look it builds on: biografi | vox | whiteboard
	look text not null,
	-- the skill's instructions (SKILL.md and its text references)
	skill text not null,
	-- upload | github
	source text not null,
	source_url text,
	-- JSON array of the file paths the skill text was read from
	files text not null default '[]',
	-- R2 key of an example video made with this template
	example_key text,
	created_at integer not null,
	updated_at integer not null
);
create index video_templates_workspace on video_templates (workspace_id, created_at);

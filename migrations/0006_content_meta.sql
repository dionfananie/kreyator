-- Per-item studio settings that the pipeline does not decide: idea details
-- (hook, angle, keywords, caption, target duration), the brief it came from
-- (platform, goal, context), the chosen video and VO styles, publish options,
-- the publish kit, and whether the item is in the production queue.
-- One JSON object, merged key by key on PATCH /contents/:id/meta.
alter table projects add column meta text not null default '{}';

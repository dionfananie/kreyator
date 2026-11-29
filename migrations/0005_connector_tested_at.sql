-- The cooldown between paid test calls needs its own clock: checked_at also
-- moves when a user connects, which must not delay the first test.
alter table connector_status add column tested_at integer;

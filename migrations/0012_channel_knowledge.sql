-- The creator's notes about a channel (audience, voice, formats, things to avoid,
-- examples), JSON. Sent to the AI with every generation step for that channel.
ALTER TABLE channels ADD COLUMN knowledge TEXT NOT NULL DEFAULT '{}';

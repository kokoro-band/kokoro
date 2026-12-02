-- Floors 2+ and the first floor's name and height. NULL keeps a one-floor project unchanged.
ALTER TABLE projects ADD COLUMN floors JSONB;
-- The floor a pending proposal targets. NULL means the first floor, as before.
ALTER TABLE layout_proposals ADD COLUMN floor_id VARCHAR(64);

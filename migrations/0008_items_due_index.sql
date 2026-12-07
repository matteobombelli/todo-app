-- The reminder cron asks every minute for each user's open items due in a two-day window, and the
-- badge count for those due up to today. Without this both walked all of the user's items, done and
-- deleted ones included, which only ever grows.
CREATE INDEX idx_items_due ON items(user_id, due_date) WHERE deleted_at IS NULL AND completed_at IS NULL;

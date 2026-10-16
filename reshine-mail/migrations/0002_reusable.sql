ALTER TABLE inboxes ADD COLUMN owner_key TEXT;
CREATE INDEX inbox_owner ON inboxes(owner_key);

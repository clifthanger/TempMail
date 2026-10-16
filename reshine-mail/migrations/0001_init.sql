CREATE TABLE inboxes (id TEXT PRIMARY KEY, address TEXT NOT NULL UNIQUE, token_hash TEXT NOT NULL, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE messages (id TEXT PRIMARY KEY, inbox_id TEXT NOT NULL REFERENCES inboxes(id) ON DELETE CASCADE, sender TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL, received_at INTEGER NOT NULL);
CREATE INDEX messages_inbox ON messages(inbox_id, received_at);
CREATE TABLE rate_limits (bucket TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires_at INTEGER NOT NULL);

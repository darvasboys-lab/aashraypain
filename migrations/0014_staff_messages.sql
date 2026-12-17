-- Internal staff-to-staff messages, independent of clinical records.
CREATE TABLE staff_messages (
 id TEXT PRIMARY KEY,
 sender_id TEXT NOT NULL REFERENCES staff_accounts(id),
 recipient_id TEXT NOT NULL REFERENCES staff_accounts(id),
 request_id TEXT NOT NULL,
 body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 1500),
 sent_at TEXT NOT NULL,
 read_at TEXT,
 CHECK(sender_id<>recipient_id),
 UNIQUE(sender_id,request_id)
);
CREATE INDEX staff_messages_inbox ON staff_messages(recipient_id,sent_at DESC,id DESC);
CREATE INDEX staff_messages_sent ON staff_messages(sender_id,sent_at DESC,id DESC);
CREATE INDEX staff_messages_unread ON staff_messages(recipient_id) WHERE read_at IS NULL;

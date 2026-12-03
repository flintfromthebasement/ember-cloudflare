-- The links a message isn't previewed with (scope "room" in src/migrations.ts), as a JSON array: those its
-- writer took the preview of out of the composer, or out of the message once it had gone, as Slack's x
-- on a preview does. The room previews a message's first link after it's sent, unless it's one of these.
-- Null for a message with none, as every message from before this has.
ALTER TABLE messages ADD COLUMN unpreviewed TEXT;

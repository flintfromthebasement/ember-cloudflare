-- When the Workspace let in the tab a scheduled message was last scheduled, edited or moved from (scope
-- "room" in src/migrations.ts), as the room heard when the tab's socket opened. A message whose tab was let
-- in before its writer's account became theirs alone (`users.claimed_at`) waits for them to send it, even
-- one the tab scheduled after, before its socket closed. Null for those scheduled before this, which go by
-- `created_at`.
ALTER TABLE scheduled_messages ADD COLUMN authorized_at TEXT;

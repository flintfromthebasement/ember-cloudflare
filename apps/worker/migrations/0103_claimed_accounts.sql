-- When an account whose email address nothing had proved became the address's owner's, kept by the
-- Workspace (scope "workspace" in src/migrations.ts) on its user, as a code emailed there does while
-- Memberful is members only (src/workspace-store.ts). Someone else may have had the account until then, so
-- a message scheduled in a room from a tab let in before it waits for the owner to send it. Null for every
-- other account.
ALTER TABLE users ADD COLUMN claimed_at TEXT;

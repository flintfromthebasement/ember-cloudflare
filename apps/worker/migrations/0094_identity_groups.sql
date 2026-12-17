-- The groups each account at the single sign-on provider is in, as its groups claim last listed them
-- (scope "workspace" in src/migrations.ts), as a JSON array, and when that was read, in milliseconds
-- since the epoch, so an older read never replaces a newer one. A sign-in and each hourly refresh keep
-- them; EMBER_MEMBER_BADGES turns them into the badge after a member's name. Null until the provider
-- has said, as for every account linked before this, and for Memberful's.
ALTER TABLE identities ADD COLUMN groups TEXT;
ALTER TABLE identities ADD COLUMN groups_read_at INTEGER NOT NULL DEFAULT 0;

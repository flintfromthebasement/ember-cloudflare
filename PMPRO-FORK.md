# PMPro's fork of Ember

This copy of Ember runs PMPro's chat at chat.paidmembershipspro.com. It is a fork of
[NYLLON-SOFTWARE/ember-cloudflare](https://github.com/NYLLON-SOFTWARE/ember-cloudflare): some of
our work goes upstream as pull requests, and some stays here. Read this before you branch, commit or
deploy, so the two never mix.

This file and the pointer at the end of `AGENTS.md` live only on `pmpro`. Never let them reach a
branch you open upstream.

## Remotes

| Remote | Repo | Use |
|---|---|---|
| `origin` | `NYLLON-SOFTWARE/ember-cloudflare` | Upstream. Fetch only; never push. PRs target its `main` (it has no `dev`). |
| `fork` | `flintfromthebasement/ember-cloudflare` | Ours. Push every branch here. |

Check `git remote -v` before every push.

## Branches

| Branch | What it is |
|---|---|
| `pmpro` | **The deploy branch.** Upstream `main`, plus our commits that stay here, plus every upstream-PR branch merged in. chat.paidmembershipspro.com runs whatever `pmpro` is. |
| `<topic>` (e.g. `bot-thread-read`) | One upstream PR: branched from `origin/main`, holding nothing PMPro-specific. |

There is no other long-lived branch. Upstream's `claude/project-thread-*` branches are the maintainers'
work in progress, so leave them alone.

## Is a change upstream material, or ours?

Ask whether any Ember deployment would want it, with no PMPro in the picture.

- **Upstream:** general features, with generic names in code, routes, settings and copy (no
  "PMPro", no PMPro-only assumptions). Examples: bots reading threads (#273), files in bot deliveries
  (#274), a request-to-join flow for private rooms, an import API, email digests.
- **Ours, at least for now:** deployment config (`wrangler.jsonc` names), anything only PMPro needs,
  and features upstream has said no to or hasn't decided on yet. Our own WordPress sign-in
  (`1eab1a18`) was reverted at the 0.7.0 sync: upstream's generic single sign-on replaced it.
- **Ask upstream first:** big product changes, such as posts rooms (slow, Facebook-group-style
  rooms where every reply is in a thread) and a home feed across rooms. Open an issue before writing
  code; if they decline, the work becomes ours.

Opening an issue or PR upstream is public, so it needs Jason's go-ahead.

## Workflows

**Upstream PR**

```sh
git fetch origin
git switch -c <topic> origin/main
# work, then: pnpm typecheck && pnpm test && pnpm build
git push -u fork <topic>
gh pr create -R NYLLON-SOFTWARE/ember-cloudflare --base main --head flintfromthebasement:<topic>
git switch pmpro && git merge --no-ff <topic>   # ship it to our deploy before upstream merges
git push fork pmpro
```

Keep upstream PRs small and one idea each. Follow `AGENTS.md` and match upstream's style, commit
messages included. When review asks for changes, fix them on `<topic>` and merge `<topic>` into
`pmpro` again.

**Ours-only change:** commit on `pmpro` (or a short branch from it, merged back) and push to `fork`.

**Sync with upstream** (often, and always before starting an upstream PR you'll also deploy):

```sh
git fetch origin
git switch pmpro && git merge origin/main   # merge, never rebase: pmpro is what's deployed
pnpm install && pnpm typecheck && pnpm test && pnpm build
git push fork pmpro
```

Once upstream merges one of our PRs, its topic branch is done: delete it locally and on `fork`.

## Deploying

Deploy from a clean `pmpro` that is pushed to `fork`, after `pnpm typecheck`, `pnpm test` and
**`pnpm build`**. Run the build on its own: the deploy uploads whatever is in `apps/web/dist`, so a
build skipped because a test failed ships the new Worker with the old web app. The Worker is
`pmpro-chat` (R2 bucket `pmpro-chat-files`, DO SQLite storage) in PMPro's Cloudflare account.

Run the deploy in an **empty environment**. `scripts/deploy.ts` uploads every key it knows that the
environment holds (`RESEND_API_KEY`, Memberful, WordPress, Turnstile and more) as Worker secrets, and
Flint's shell profile loads `~/.env`, which holds unrelated ones, as well as `CF_*` tokens that wrangler
reads for other accounts. On 2026-11-10 a deploy from the normal shell uploaded the basement's
`RESEND_API_KEY` to `pmpro-chat`; it was deleted two minutes later.

```sh
env -i PATH="$PATH" HOME="$HOME" bash -c '
  export CLOUDFLARE_API_TOKEN=$(grep "^CF_API_TOKEN_PMPRO_EMBER=" ~/.env | cut -d= -f2- | tr -d "\"")
  export CLOUDFLARE_ACCOUNT_ID=$(printf "Authorization: Bearer %s\n" "$CLOUDFLARE_API_TOKEN" \
    | curl -s -H @- https://api.cloudflare.com/client/v4/accounts | jq -r ".result[0].id")
  exec pnpm run deploy'
```

The deploy's first line says which keys it is uploading: only `CLOUDFLARE_ACCOUNT_ID` is expected. The
single sign-on keys (`SSO_ISSUER`, `SSO_CLIENT_ID`, `SSO_CLIENT_SECRET`) are already secrets on the Worker
and stay without being passed; set or change one the same way, ending with
`jq -j .client_secret <client file> | pnpm exec wrangler secret put SSO_CLIENT_SECRET`: the value goes
from the file through a pipe, never on a command line.

**Keep tokens and secrets off command lines and out of process listings.** Never write a token's value
on a command line, `env -i NAME=value …` included: every process's arguments are readable by anyone on
the box, and a listing prints them. Read it from its file inside the empty environment, as above, and
hand it to `curl` as a header on standard input (`-H @-`). Never run `pgrep -a`/`-f`, `ps` with command
lines or environments (`ps -ef`, `ps aux`, `ps e`), `/proc/<pid>/cmdline` or `environ`, or anything else
that prints a wrangler process's command line or environment; to stop one, keep its PID (`$!`) when you
start it. At the 2026-12-02 cutover, a `pgrep -af` of a `wrangler tail` started as
`env -i … CLOUDFLARE_API_TOKEN="$T" …` printed the token.

After a deploy the Workspace and busy rooms can run the previous code for a minute or more: new methods
answer "The RPC receiver does not implement the method" and sign-in callbacks can fail until they've
switched. Polling them every few seconds keeps the old ones alive longer, so check every 20 seconds or so.

Migrations keep their file names forever, since each Durable Object records applied ones by name. Ours
(`0052_posts_rooms`, `0053_comment_replies`, `0054_posts_by_admins`, `0093_unpreviewed_links`) share numbers with upstream's and
sit among them in file-name order in `MIGRATIONS`, as the storage test reads the directory.

### The test site

`pmpro-chat-staging` (`https://pmpro-chat-staging.bitter-truth-8702.workers.dev`, R2 bucket
`pmpro-chat-staging-files`, its own Durable Objects, no real member data) signs in against
staging.paidmembershipspro.com. Deploy to it from a worktree with an untracked `wrangler.staging.jsonc`,
made from that branch's `wrangler.jsonc` with the names changed, and `pnpm run deploy --config
wrangler.staging.jsonc`, in the same empty environment. Check the config's `name` before every deploy.
Its admin's sign-in, the WordPress test users and the OIDC client are in `~/logs/ember-staging/` (mode
600). Every change to `pmpro` goes there before live.

### Going back after a deploy

`POST /api/pmpro/restore_point` (administrators) answers the time and the workspace's and search index's
storage bookmarks; note it before a deploy, then wait 30 seconds, since restoring to a time can lose the
last seconds before it. To go back: deploy a rollback build first, then
`POST /api/pmpro/restore` `{ "at": "<time>", "confirm": "restore" }`, which sets every room, the search
index and the workspace to restore their storage as it was then (Durable Objects' point-in-time recovery,
30 days) and restarts them, losing everything since. Run it again if it lists failures: an object still
on older code lacks the method a while. `src/pmpro-restore.ts` is the same file in both builds.

Rehearsed on a fresh test Worker (2026-12-01): the cutover took 3.5 minutes with sign-in failing for
about 66 seconds, from the deploy until the sign-in settings changed; going back failed sign-ins for about
40 seconds. On the way back, change only settings the earlier code knows: it answers 422 to the newer
`ssoJoin`/`ssoSignIn`, so send `{"memberfulJoin": true, "memberfulSignIn": true}` alone.

A rollback build is the earlier `pmpro` plus whatever the newer code made that a deploy can't take away:
for the 0.7.0 sync that's the `AppConnector` and `OutsideAi` Durable Object classes and their `v6`/`v7`
migration tags (Cloudflare refuses the plain earlier build, code 10074), plus `pmpro-restore.ts`. Branch
`rollback-sso-sync` is that build on `b0142704`. The earlier code runs on the newer storage, so a
rollback without a restore works too, once single sign-on's accounts are moved back (below). Afterwards,
check `https://chat.paidmembershipspro.com/api/health` and that a string new in the web app is in the
live `assets/index-*.js`.

After a sign-in change, watch it for 20 minutes: `wrangler tail pmpro-chat --format json` (in the empty
environment, into a file) for exceptions and 5xx, and www's sign-on addresses (`/wp-json/pmpro-ember/oidc/`
`token`, `userinfo`, `jwks`, discovery) in www's Apache log, `/var/log/apache2/access.log` on pmpro-web1
(root:adm, through `pmpro-ssh paidmembershipspro.com`). The vhost's own `logs/access.log` has been empty
since 2024. In the tail, sockets closing (`canceled`, `responseStreamDisconnected`) are normal, as is an
empty 404 to a bot polling a room it isn't in.

`scripts/deploy.test.ts` fails on `pmpro` by design: it expects the stock `ember` names that
`wrangler.jsonc` renames. Every other test passes.

## App icon and workspace logo

The installed app, the favicon (with its unread dot), the Apple touch icon, `/favicon.ico`,
`/apple-touch-icon*.png`, the error pages, the unsupported-browser page and pushes all show the **app
icon**, from `/app-icon` (`apps/worker/src/app-icon.ts`). On `pmpro` that is PMPro's tile, the files in
`apps/web/public/logos/pmpro-1/` that `EMBER_APP_ICONS` in `wrangler.jsonc` names. Changing it takes a
deploy: put the new files in a new folder (`pmpro-2`), point the variable at it, and deploy.

The **workspace logo** (Workspace settings, or `PUT /api/account/logo` with all three parts `logo`,
`large` and `small`) only shows inside the app: the rail, the sign-in and join pages, invitation cards
and the settings preview. It is PMPro's plain logo, `/home/flint/data/pmpro-avatar-512.png` (logo and
large) and `pmpro-logo-192.png` (small). A missing part answers 200 but serves Ember's stock flame.

`/app-icon` answers `no-cache` with an ETag, so a browser never shows an app icon a deploy has replaced.
Safari keeps its own copies of a site's icons, which an "Add to Dock" app can go on using.

## Membership badges

A pill after a member's name (messages, room and workspace member lists, the new-DM picker, their page)
says what they are on paidmembershipspro.com: **Team** for the staff `team.subjects` lists by their www
user id (the subject single sign-on proves, which nobody can change of their own), whatever their role in
the chat, else the highest of **Max** (level 21), **VIP** (16, legacy), **Plus** (20) and **Standard**
(6). Free (7), the download and course levels, anyone suspended, bots and agents get none. Being an
administrator here gives no badge, and an account with no linked www user (as PMPro Admin) can't be on
the team. A refresh the provider refuses, or that goes unanswered for a day, clears the account's levels
and its badge, Team included, until they sign in again. Badges go only by the account at
`EMBER_MEMBER_BADGES.issuer`, and the Workspace works them out itself: raw level ids and www user ids
never leave it, not even to a Worker of another version mid-deploy. `EMBER_MEMBER_BADGES` in `wrangler.jsonc`
sets the labels, colours and level ids; changing them takes a deploy. A pill can't be typed into a name,
so a name like "Chris [PMPro Max]" stays plain text next to a real one.

The level ids come from pmpro-ember's `groups` claim, which the Workspace keeps per linked account
(`identities.groups`, migration `0094_identity_groups`) at every sign-in and at the hourly refresh of
each account's token, so a change on www shows within about an hour, or at once when they sign in.
Someone already signed in when this ships gets theirs at their next refresh; someone whose account was
moved over at the cutover and hasn't signed in with single sign-on since has no refresh token, so no
badge until they sign in. The code is generic (any provider's
groups claim), so it could go upstream.

## Admin changes on the live chat

Flint has an administrator account on chat.paidmembershipspro.com, "PMPro Admin", whose email and
password are `EMBER_PMPRO_EMAIL` and `EMBER_PMPRO_PASSWORD` in `~/.env`. Use it for room settings and
other admin changes; Flint's and Nugget's bot accounts can't make them. Sign in with
`POST /api/session` (`{"emailAddress", "password"}`), sending `Origin: https://chat.paidmembershipspro.com`
and `Sec-Fetch-Site: same-origin`, or Ember refuses the request as cross-site. Keep the cookie in the
scratchpad, make the change (for example `PATCH /api/rooms/<id>` with `{"posts": true}`), then
`DELETE /api/session` and delete the cookie file.

## Sign-in: single sign-on with Paid Memberships Pro

People sign in with upstream's OpenID Connect single sign-on, the `pmpro-ember` plugin on
www.paidmembershipspro.com being the provider. Workspace settings: Single sign-on and SSO only on, named
"Paid Memberships Pro"; Members only, Memberful, Open, the join link and email domains off; "Link
accounts by verified email" off (www doesn't verify addresses, and the plugin says `email_verified`).
Allowed groups empty: the plugin's "everyone with an account" setting decides who gets in, and `groups`
lists level IDs for later.

**The issuer is `https://www.paidmembershipspro.com/wp-json/pmpro-ember/oidc` and never changes.** Ember
links accounts by issuer and subject (the WordPress user ID), so another issuer, even www's own root,
which pmpro-mcp's OAuth server holds, makes everyone a new person. Staging's is
`https://staging.paidmembershipspro.com/wp-json/pmpro-ember/oidc`.

Ours-only on top of upstream:

- The sign-in page offers only the Paid Memberships Pro button; `/session/new?password=1` adds the
  password form, for the PMPro Admin account, testing, and members who had a password connecting their
  account with upstream's own flow (Jason, 2026-12-01).
- `/auth/login`, and `/auth/memberful` while no Memberful site is set, start `/auth/sso`.
- The app shell, error pages, `/favicon.ico` and `/apple-touch-icon.png` use the workspace logo.
- Administrators' API: `GET /api/pmpro/sign_ins` (everyone but guests, bots and agents, with their linked
  accounts, and the issuer); `POST /api/pmpro/identities` `{ userId, subject }` links a person to a
  WordPress user at the issuer, `DELETE` with `{ userId }` undoes it; `POST /api/pmpro/identities/move`
  `{ from, to?, via? }` moves every account linked at `from` to `to` (the issuer unless given), as the
  cutover moved the WordPress sign-in's links (`from: "https://www.paidmembershipspro.com"`), and back
  with `{ from: <issuer>, to: "https://www.paidmembershipspro.com", via: "memberful" }`. Moving to single
  sign-on tags members' sessions from before, so a back-channel logout naming them ends those too.

**www's page cache (Surge) and the provider.** Surge stores `/wp-json/` answers, 404s included, for 12
hours, and `wp surge flush` without `--delete` only expires entries that have flags, which these don't. At
the 2026-12-02 cutover it replayed a 404 for the discovery address stored before the client existed. After
making the client, and after any provider reset or key change, remove the Surge files for the discovery
and JWKS addresses (find them under `wp-content/cache/surge/` by the `path` in their meta; never run
`wp surge flush --delete`, which wipes all of www's page cache). JWKS is cached the same way, so a key
change needs its file removed too.

### After the cutover: what to clean up, and when

The cutover went live on 2026-12-02 at 00:28 UTC (`6181d33d`). Nothing below was done that night; each
step waits for Jason's word.

- By about 2026-12-31: the restore point noted before the deploy (2026-12-02T00:27:12Z) passes Durable
  Objects' 30 days of point-in-time recovery, so a restore to before the cutover is no longer possible.
- After one to two weeks of steady sign-ins, together, since each is what a rollback needs:
  - on www, turn off "Earlier sign-in" (pmpro-ember's 0.2 `ember/v1` endpoints) and remove the 0.2
    secrets from its settings;
  - delete the `WORDPRESS_*` secrets on `pmpro-chat`, which only the rollback build reads, and with them
    retire `rollback-sso-sync`;
  - remove the Surge file moved aside that night and the backups in
    `/root/backups/ember-oidc-cutover-20261202/` on pmpro-web1.
- When Jason says so, for each one: the test Workers `pmpro-chat-staging` and `pmpro-chat-rehearsal`
  and their buckets, and staging WordPress's test setup (pmpro-ember 0.3.0 pointed at the rehearsal
  Worker, its key file and `wp-config.php` define, the `.htaccess` line, the test users).

## Related code outside this repo

- `pmpro-ember` WordPress plugin (`/home/flint/projects/pmpro-ember/`, strangerstudios/pmpro-ember):
  the OpenID Connect provider (0.3.0). Its 0.2 `ember/v1` endpoints stay on behind "Earlier sign-in"
  until the cutover is settled, for a rollback (see "After the cutover" above).
- Flint's and Nugget's Ember bots live in the Stranger Agents gateway (`strangerstudios/agents`),
  not here. See `docs/ops/nugget.md` in Flint's home repo.

## Open PRs and status

| PR | Branch | Status |
|---|---|---|
| [#273](https://github.com/NYLLON-SOFTWARE/ember-cloudflare/pull/273) Let bots read a thread | `bot-thread-read` | Merged upstream (in 0.7.0); delete the branch |
| [#274](https://github.com/NYLLON-SOFTWARE/ember-cloudflare/pull/274) Give bots the files people post | `bot-attachments` | Merged upstream (in 0.7.0); delete the branch |
| — Posts rooms: Facebook-group-style feed, comments two levels deep, post icon, only-admins-post setting | `posts-rooms` | Not proposed upstream yet: open an issue first. Merged into `pmpro` and live since 2026-11-10 |
| [#285](https://github.com/NYLLON-SOFTWARE/ember-cloudflare/pull/285) Quote line by line in the composer, as Slack does | `composer-quotes` | Merged upstream (in 0.7.0); delete the branch |
| — A hand cursor over everything that can be pressed | `pointer-cursors` | Upstream candidate, not proposed yet; merged into `pmpro` |
| — Preview a message's link after it's sent, when the composer didn't | `server-link-previews` | Upstream candidate, not proposed yet; merged into `pmpro` and live since 2026-11-10. Since 0.7.0 it uses upstream's `store.addPreview`, beside upstream's own late preview of pasted links |
| — Remove a link's preview, as Slack does: one taken out of the composer stays out once sent, and an x on each preview after | `preview-dismiss` | Ours (upstream candidate together with `server-link-previews`); PR open against `pmpro`, staging only. Adds room migration `0093_unpreviewed_links` and frame `message.unpreview` |
| [fork #2](https://github.com/flintfromthebasement/ember-cloudflare/pull/2) Count unread conversations in the tab's title and dot its icon | `tab-badge` | Ours for now (upstream candidate); merged into `pmpro` and live since 2026-12-01 (`b0142704`) |
| [fork #3](https://github.com/flintfromthebasement/ember-cloudflare/pull/3) Catch up with upstream 0.7.0, signing in with single sign-on | `sso-sync` | Ours; merged into `pmpro` as `6181d33d` and live since 2026-12-02. Its rollback build is `rollback-sso-sync` |

Update this table whenever a PR opens, merges or closes.

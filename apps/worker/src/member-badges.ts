import { MEMBER_BADGE_TONES, type MemberBadge, type MemberBadgeTone, type Role, type UserStatus } from "@ember/protocol";
import type { Env } from "./env";

/** One badge EMBER_MEMBER_BADGES names: its label and colour, and the groups that earn it. */
interface BadgeRule extends MemberBadge {
  groups: string[];
}

/**
 * The staff badge: its label and colour, and the accounts that have it, by their subjects at the badges'
 * issuer, the ids sign-in proves are theirs (a membership site's user ids), which nobody can change of their own.
 */
interface TeamRule extends MemberBadge {
  subjects: string[];
}

/**
 * The badges a deployment gives, as EMBER_MEMBER_BADGES says, all by the accounts people sign in with at
 * `issuer`, the single sign-on provider's: `team`, the staff badge, for the accounts it lists, whatever
 * their role here, and `badges`, the rest, highest first, each earned by any of its `groups`, as the
 * provider's groups claim lists them. Someone in several groups has only the highest, and someone on the
 * team only the team's. Without an issuer nobody has one.
 */
export interface MemberBadges {
  issuer: string | null;
  team: TeamRule | null;
  badges: BadgeRule[];
}

export const NO_BADGES: MemberBadges = { issuer: null, team: null, badges: [] };

/** The team as the setting gives it, or null without a label and a list of subjects, each a nonempty id. */
function teamOf(given: unknown): TeamRule | null {
  const badge = badgeOf(given);
  const { subjects } = (given ?? {}) as Record<string, unknown>;
  if (!badge || !Array.isArray(subjects)) return null;
  // As ids are written by hand: numbers and stray spaces are taken as the ids they mean, and anything else is no id.
  const ids = subjects.flatMap((subject) => (typeof subject === "string" || typeof subject === "number" ? [String(subject).trim()] : [])).filter((id) => id !== "");
  return { ...badge, subjects: ids };
}

const LONGEST_LABEL = 24;

const toneOf = (tone: unknown): MemberBadgeTone => (MEMBER_BADGE_TONES.includes(tone as MemberBadgeTone) ? (tone as MemberBadgeTone) : "gray");

/** A badge as the setting gives one, or null for anything without a label. */
function badgeOf(given: unknown): MemberBadge | null {
  if (typeof given !== "object" || given === null) return null;
  const { label, tone } = given as Record<string, unknown>;
  if (typeof label !== "string" || label.trim() === "") return null;
  return { label: label.trim().slice(0, LONGEST_LABEL), tone: toneOf(tone) };
}

let parsed: { from: unknown; badges: MemberBadges } = { from: undefined, badges: NO_BADGES };

/**
 * The badges EMBER_MEMBER_BADGES gives, a JSON object (or its text) such as
 * `{"issuer": "https://…", "team": {"label": "Team", "tone": "blue", "subjects": ["1"]}, "badges": [{"label": "Max", "tone": "green", "groups": ["21"]}]}`.
 * None while it's unset, or isn't such an object, which a deploy is told of in the log.
 */
export function memberBadgesOf(env: Pick<Env, "EMBER_MEMBER_BADGES">): MemberBadges {
  const given = env.EMBER_MEMBER_BADGES;
  if (given === parsed.from) return parsed.badges;
  let badges = NO_BADGES;
  try {
    const setting = typeof given === "string" ? (JSON.parse(given) as unknown) : given;
    if (typeof setting === "object" && setting !== null) {
      const { issuer, team, badges: rules } = setting as Record<string, unknown>;
      if (typeof issuer === "string" && issuer !== "") {
        badges = {
          issuer,
          team: teamOf(team),
          badges: (Array.isArray(rules) ? rules : []).flatMap((rule) => {
            const badge = badgeOf(rule);
            const groups = (rule as { groups?: unknown }).groups;
            return badge && Array.isArray(groups) ? [{ ...badge, groups: groups.map(String) }] : [];
          }),
        };
      }
    }
  } catch {
    console.error("EMBER_MEMBER_BADGES isn't JSON, so nobody has a badge.");
  }
  parsed = { from: given, badges };
  return badges;
}

/**
 * An account someone signs in with elsewhere, as their badge goes by it: where, their id there, the groups
 * the provider last listed it in, or null for none kept, and when it said, 0 for never. Null groups said
 * at some time are the provider no longer vouching for the account (`Workspace.endUnvouched`), as a sign-in
 * or a refresh keeps a list, if any.
 */
export interface SignInAccount {
  issuer: string;
  subject: string;
  groups: string[] | null;
  readAt: number;
}

/** Whom a badge is for: someone as the directory lists them, with the accounts they sign in with elsewhere. */
export interface Badged {
  role: Role;
  status: UserStatus;
  agent: boolean;
  signInAccounts: SignInAccount[];
}

/**
 * The badge someone has, by their account at the badges' issuer: none for anyone who isn't active, as a
 * member whose membership lapsed is suspended, nor for a bot or an agent, nor while the provider no longer
 * vouches for the account, the team's for an account the team lists, whatever their role here, and
 * otherwise the highest badge any of its groups earns.
 */
export function badgeFor({ role, status, agent, signInAccounts }: Badged, { issuer, team, badges }: MemberBadges): MemberBadge | null {
  if (status !== "active" || role === "bot" || agent) return null;
  const account = signInAccounts.find((account) => account.issuer === issuer);
  if (!account || (account.groups === null && account.readAt > 0)) return null;
  if (team?.subjects.includes(account.subject)) return { label: team.label, tone: team.tone, team: true };
  const { groups } = account;
  const rule = groups && badges.find((badge) => badge.groups.some((group) => groups.includes(group)));
  return rule ? { label: rule.label, tone: rule.tone } : null;
}

/** Whether `a` and `b` are the same badge, or both none. */
export const sameBadge = (a: MemberBadge | null | undefined, b: MemberBadge | null | undefined) => a?.label === b?.label && a?.tone === b?.tone && a?.team === b?.team;

/** The accounts the directory's `sign_in_accounts` column lists, as a JSON array of [issuer, subject, groups, read at] rows. */
export function signInAccountsIn(kept: string | null): SignInAccount[] {
  try {
    const rows = JSON.parse(kept ?? "[]") as unknown;
    return Array.isArray(rows)
      ? rows.flatMap((row) =>
          Array.isArray(row) && row.length === 4
            ? [{ issuer: String(row[0]), subject: String(row[1]), groups: groupsIn(typeof row[2] === "string" ? row[2] : null), readAt: Number(row[3]) || 0 }]
            : [],
        )
      : [];
  } catch {
    return [];
  }
}

/** The groups an identity's `groups` column keeps, or null for none kept, or anything that isn't a list. */
export function groupsIn(kept: string | null): string[] | null {
  if (kept === null) return null;
  try {
    const groups = JSON.parse(kept) as unknown;
    return Array.isArray(groups) ? groups.map(String) : null;
  } catch {
    return null;
  }
}

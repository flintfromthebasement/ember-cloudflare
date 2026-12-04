import { MEMBER_BADGE_TONES, type MemberBadge, type MemberBadgeTone, type Role, type UserStatus } from "@ember/protocol";
import type { Env } from "./env";

/** One badge EMBER_MEMBER_BADGES names: its label and colour, and the groups that earn it. */
interface BadgeRule extends MemberBadge {
  groups: string[];
}

/**
 * The staff badge: its label and colour, and the accounts that have it, by their subjects at `issuer`, the
 * ids sign-in proves are theirs (a membership site's user ids), which nobody can change of their own.
 */
interface TeamRule extends MemberBadge {
  issuer: string;
  subjects: string[];
}

/**
 * The badges a deployment gives, as EMBER_MEMBER_BADGES says: `team`, the staff badge, for the accounts it
 * lists, whatever their role here, and `badges`, the rest, highest first, each earned by any of its
 * `groups`, as the single sign-on provider's groups claim lists them. Someone in several groups has only
 * the highest, and someone on the team only the team's.
 */
export interface MemberBadges {
  team: TeamRule | null;
  badges: BadgeRule[];
}

const NONE: MemberBadges = { team: null, badges: [] };

/** The team as the setting gives it, or null without a label, an issuer and a list of subjects. */
function teamOf(given: unknown): TeamRule | null {
  const badge = badgeOf(given);
  const { issuer, subjects } = (given ?? {}) as Record<string, unknown>;
  return badge && typeof issuer === "string" && issuer !== "" && Array.isArray(subjects) ? { ...badge, issuer, subjects: subjects.map(String) } : null;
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

let parsed: { from: unknown; badges: MemberBadges } = { from: undefined, badges: NONE };

/**
 * The badges EMBER_MEMBER_BADGES gives, a JSON object (or its text) such as
 * `{"team": {"label": "Team", "tone": "blue", "issuer": "https://…", "subjects": ["1"]}, "badges": [{"label": "Max", "tone": "green", "groups": ["21"]}]}`.
 * None while it's unset, or isn't such an object, which a deploy is told of in the log.
 */
export function memberBadgesOf(env: Pick<Env, "EMBER_MEMBER_BADGES">): MemberBadges {
  const given = env.EMBER_MEMBER_BADGES;
  if (given === parsed.from) return parsed.badges;
  let badges = NONE;
  try {
    const setting = typeof given === "string" ? (JSON.parse(given) as unknown) : given;
    if (typeof setting === "object" && setting !== null) {
      const { team, badges: rules } = setting as Record<string, unknown>;
      badges = {
        team: teamOf(team),
        badges: (Array.isArray(rules) ? rules : []).flatMap((rule) => {
          const badge = badgeOf(rule);
          const groups = (rule as { groups?: unknown }).groups;
          return badge && Array.isArray(groups) ? [{ ...badge, groups: groups.map(String) }] : [];
        }),
      };
    }
  } catch {
    console.error("EMBER_MEMBER_BADGES isn't JSON, so nobody has a badge.");
  }
  parsed = { from: given, badges };
  return badges;
}

/** An account someone signs in with elsewhere: where, and their id there. */
export interface SignInAccount {
  issuer: string;
  subject: string;
}

/**
 * Whom a badge is for: someone as the directory lists them, with the groups their account at the provider
 * is in, or null while it hasn't said, and the accounts they sign in with elsewhere.
 */
export interface Badged {
  role: Role;
  status: UserStatus;
  agent: boolean;
  groups: string[] | null;
  signInAccounts: SignInAccount[];
}

/**
 * The badge someone has: none for anyone who isn't active, as a member whose membership lapsed is
 * suspended, nor for a bot or an agent, the team's for an account the team lists, whatever their role
 * here, and otherwise the highest badge any of their groups earns.
 */
export function badgeFor({ role, status, agent, groups, signInAccounts }: Badged, { team, badges }: MemberBadges): MemberBadge | null {
  if (status !== "active" || role === "bot" || agent) return null;
  if (team && signInAccounts.some(({ issuer, subject }) => issuer === team.issuer && team.subjects.includes(subject))) {
    return { label: team.label, tone: team.tone, team: true };
  }
  const rule = groups && badges.find((badge) => badge.groups.some((group) => groups.includes(group)));
  return rule ? { label: rule.label, tone: rule.tone } : null;
}

/** Whether `a` and `b` are the same badge, or both none. */
export const sameBadge = (a: MemberBadge | null, b: MemberBadge | null) => a?.label === b?.label && a?.tone === b?.tone && a?.team === b?.team;

/** The accounts the directory's `sign_in_accounts` column lists, as a JSON array of [issuer, subject] pairs. */
export function signInAccountsIn(kept: string | null): SignInAccount[] {
  try {
    const pairs = JSON.parse(kept ?? "[]") as unknown;
    return Array.isArray(pairs) ? pairs.flatMap((pair) => (Array.isArray(pair) && pair.length === 2 ? [{ issuer: String(pair[0]), subject: String(pair[1]) }] : [])) : [];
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

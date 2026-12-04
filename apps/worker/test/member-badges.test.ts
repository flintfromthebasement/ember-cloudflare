import { describe, expect, it } from "vitest";
import { badgeFor, groupsIn, memberBadgesOf, signInAccountsIn } from "../src/member-badges";

// PMPro's levels on paidmembershipspro.com, highest first, as wrangler.jsonc gives them.
const WWW = "https://www.paidmembershipspro.com/wp-json/pmpro-ember/oidc";
const PMPRO = {
  issuer: WWW,
  team: { label: "Team", tone: "blue", subjects: ["1", "31"] },
  badges: [
    { label: "Max", tone: "green", groups: ["21"] },
    { label: "VIP", tone: "violet", groups: ["16"] },
    { label: "Plus", tone: "amber", groups: ["20"] },
    { label: "Standard", tone: "gray", groups: ["6"] },
  ],
};
const badges = memberBadgesOf({ EMBER_MEMBER_BADGES: JSON.stringify(PMPRO) });
const member = { role: "member" as const, status: "active" as const, agent: false };
/** Someone whose account at `issuer` has `subject`, in `groups` as read at `readAt` (0, never). */
const at = (subject: string, groups: string[] | null, { issuer = WWW, readAt = 1 } = {}) => ({ ...member, signInAccounts: [{ issuer, subject, groups, readAt }] });
const team = { label: "Team", tone: "blue", team: true };

describe("Membership badges", () => {
  it("gives the highest badge any of a member's groups earns", () => {
    expect(badgeFor(at("9", ["6", "20"]), badges)).toEqual({ label: "Plus", tone: "amber" });
    expect(badgeFor(at("9", ["20", "21", "16"]), badges)).toEqual({ label: "Max", tone: "green" });
    expect(badgeFor(at("9", ["16"]), badges)).toEqual({ label: "VIP", tone: "violet" });
  });

  it("gives none for a free level, a level no badge names, as the Accelerator (22), no levels, or groups never read", () => {
    expect(badgeFor(at("9", ["7"]), badges)).toBeNull();
    expect(badgeFor(at("9", ["22"]), badges)).toBeNull();
    expect(badgeFor(at("9", ["22", "44", "23"]), badges)).toBeNull();
    expect(badgeFor(at("9", []), badges)).toBeNull();
    expect(badgeFor(at("9", null, { readAt: 0 }), badges)).toBeNull();
    expect(badgeFor({ ...member, signInAccounts: [] }, badges)).toBeNull();
  });

  it("gives the team's badge to the accounts the team lists, whatever their role or groups, and to nobody else", () => {
    expect(badgeFor(at("31", ["21"]), badges)).toEqual(team);
    // Linked by hand, before the provider has said anything of them.
    expect(badgeFor({ ...at("1", null, { readAt: 0 }), role: "administrator" }, badges)).toEqual(team);
    // An administrator the team doesn't list has their membership's badge, or none.
    expect(badgeFor({ ...at("999", ["20"]), role: "administrator" }, badges)).toEqual({ label: "Plus", tone: "amber" });
    expect(badgeFor({ ...member, role: "administrator", signInAccounts: [] }, badges)).toBeNull();
    // The same id, or the same groups, at another issuer is someone else.
    expect(badgeFor(at("1", null, { issuer: "https://staging.example.com" }), badges)).toBeNull();
    expect(badgeFor(at("9", ["21"], { issuer: "https://staging.example.com" }), badges)).toBeNull();
  });

  it("gives none, the team's included, once the provider no longer vouches for the account", () => {
    // `endUnvouched` forgets the groups as of when it gave up on the account: null, read at some time.
    expect(badgeFor(at("31", null), badges)).toBeNull();
    expect(badgeFor(at("9", null), badges)).toBeNull();
    // A sign-in since lists groups again, and the team's badge is back.
    expect(badgeFor(at("31", []), badges)).toEqual(team);
  });

  it("goes by the badges' issuer's account alone, when someone has accounts at several", () => {
    const signInAccounts = [
      { issuer: "https://old.example.com", subject: "9", groups: ["21"], readAt: 5 },
      { issuer: WWW, subject: "9", groups: null, readAt: 9 },
    ];
    expect(badgeFor({ ...member, signInAccounts }, badges)).toBeNull();
  });

  it("gives none to anyone who isn't active, nor to bots and agents", () => {
    for (const status of ["suspended", "deactivated", "banned"] as const) expect(badgeFor({ ...at("9", ["21"]), status }, badges)).toBeNull();
    expect(badgeFor({ ...at("1", null, { readAt: 0 }), status: "suspended" }, badges)).toBeNull();
    expect(badgeFor({ ...at("9", ["21"]), role: "bot" }, badges)).toBeNull();
    expect(badgeFor({ ...at("9", ["21"]), agent: true }, badges)).toBeNull();
  });

  it("reads the setting as an object or its text, and gives nobody a badge for anything else", () => {
    expect(memberBadgesOf({ EMBER_MEMBER_BADGES: PMPRO }).badges).toHaveLength(4);
    expect(memberBadgesOf({ EMBER_MEMBER_BADGES: undefined })).toEqual({ issuer: null, team: null, badges: [] });
    expect(memberBadgesOf({ EMBER_MEMBER_BADGES: "{not json" })).toEqual({ issuer: null, team: null, badges: [] });
    // Without an issuer, nobody's account is the one the badges go by.
    expect(memberBadgesOf({ EMBER_MEMBER_BADGES: JSON.stringify({ ...PMPRO, issuer: undefined }) })).toEqual({ issuer: null, team: null, badges: [] });
    expect(memberBadgesOf({ EMBER_MEMBER_BADGES: JSON.stringify({ issuer: WWW, badges: [{ label: "", groups: ["1"] }, { label: "X", groups: "1" }] }) }).badges).toEqual([]);
    // Without a label or a list of subjects there's no team.
    expect(memberBadgesOf({ EMBER_MEMBER_BADGES: JSON.stringify({ issuer: WWW, team: { subjects: ["1"] } }) }).team).toBeNull();
    expect(memberBadgesOf({ EMBER_MEMBER_BADGES: JSON.stringify({ issuer: WWW, team: { label: "Team", subjects: "1" } }) }).team).toBeNull();
  });

  it("takes the team's subjects written as numbers, or with spaces, as the ids they mean, and drops anything else", () => {
    const { team: rule } = memberBadgesOf({ EMBER_MEMBER_BADGES: JSON.stringify({ issuer: WWW, team: { label: "Team", subjects: [1, " 31 ", "", "  ", null, { id: 5 }, true, 150966] } }) });
    expect(rule?.subjects).toEqual(["1", "31", "150966"]);
    const numbered = { ...memberBadgesOf({ EMBER_MEMBER_BADGES: JSON.stringify({ ...PMPRO, team: { label: "Team", tone: "blue", subjects: [1, 31] } }) }) };
    expect(badgeFor(at("31", ["6"]), numbered)).toEqual(team);
    expect(badgeFor(at("3", ["6"]), numbered)).toEqual({ label: "Standard", tone: "gray" });
  });

  it("takes an unknown tone as gray, and cuts a long label", () => {
    const [badge] = memberBadgesOf({ EMBER_MEMBER_BADGES: JSON.stringify({ issuer: WWW, badges: [{ label: "A".repeat(40), tone: "red", groups: [6] }] }) }).badges;
    expect(badge).toEqual({ label: "A".repeat(24), tone: "gray", groups: ["6"] });
  });

  it("reads kept groups and accounts, and nothing else as them", () => {
    expect(groupsIn('["6","21"]')).toEqual(["6", "21"]);
    expect(groupsIn(null)).toBeNull();
    expect(groupsIn("nope")).toBeNull();
    expect(groupsIn('{"6":true}')).toBeNull();
    expect(signInAccountsIn(JSON.stringify([["https://a.example", "1", '["6"]', 7], ["https://a.example", "2", null, 0], ["x"]]))).toEqual([
      { issuer: "https://a.example", subject: "1", groups: ["6"], readAt: 7 },
      { issuer: "https://a.example", subject: "2", groups: null, readAt: 0 },
    ]);
    expect(signInAccountsIn(null)).toEqual([]);
  });
});

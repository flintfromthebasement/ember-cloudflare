import { describe, expect, it } from "vitest";
import { badgeFor, groupsIn, memberBadgesOf, signInAccountsIn } from "../src/member-badges";

// PMPro's levels on paidmembershipspro.com, highest first, as wrangler.jsonc gives them.
const WWW = "https://www.paidmembershipspro.com/wp-json/pmpro-ember/oidc";
const PMPRO = {
  team: { label: "Team", tone: "blue", issuer: WWW, subjects: ["1", "31"] },
  badges: [
    { label: "Max", tone: "green", groups: ["21"] },
    { label: "VIP", tone: "violet", groups: ["16"] },
    { label: "Plus", tone: "amber", groups: ["20"] },
    { label: "Standard", tone: "gray", groups: ["6"] },
  ],
};
const badges = memberBadgesOf({ EMBER_MEMBER_BADGES: JSON.stringify(PMPRO) });
const member = { role: "member" as const, status: "active" as const, agent: false, signInAccounts: [] };
const at = (subject: string, issuer = WWW) => ({ signInAccounts: [{ issuer, subject }] });

describe("Membership badges", () => {
  it("gives the highest badge any of a member's groups earns", () => {
    expect(badgeFor({ ...member, groups: ["6", "20"] }, badges)).toEqual({ label: "Plus", tone: "amber" });
    expect(badgeFor({ ...member, groups: ["20", "21", "16"] }, badges)).toEqual({ label: "Max", tone: "green" });
    expect(badgeFor({ ...member, groups: ["16"] }, badges)).toEqual({ label: "VIP", tone: "violet" });
  });

  it("gives none for a free level, no levels, or groups never read", () => {
    expect(badgeFor({ ...member, groups: ["7"] }, badges)).toBeNull();
    expect(badgeFor({ ...member, groups: [] }, badges)).toBeNull();
    expect(badgeFor({ ...member, groups: null }, badges)).toBeNull();
  });

  it("gives the team's badge to the accounts the team lists, whatever their role or groups, and to nobody else", () => {
    const team = { label: "Team", tone: "blue", team: true };
    expect(badgeFor({ ...member, ...at("31"), groups: ["21"] }, badges)).toEqual(team);
    expect(badgeFor({ ...member, role: "administrator", ...at("1"), groups: null }, badges)).toEqual(team);
    // An administrator the team doesn't list has their membership's badge, or none.
    expect(badgeFor({ ...member, role: "administrator", ...at("999"), groups: ["20"] }, badges)).toEqual({ label: "Plus", tone: "amber" });
    expect(badgeFor({ ...member, role: "administrator", groups: null }, badges)).toBeNull();
    // The same id at another issuer is someone else.
    expect(badgeFor({ ...member, ...at("1", "https://staging.example.com"), groups: null }, badges)).toBeNull();
    // Without a whole team setting there's no team.
    expect(memberBadgesOf({ EMBER_MEMBER_BADGES: JSON.stringify({ team: { label: "Team", subjects: ["1"] } }) }).team).toBeNull();
  });

  it("gives none to anyone who isn't active, nor to bots and agents", () => {
    for (const status of ["suspended", "deactivated", "banned"] as const) expect(badgeFor({ ...member, status, groups: ["21"] }, badges)).toBeNull();
    expect(badgeFor({ ...member, ...at("1"), status: "suspended", groups: null }, badges)).toBeNull();
    expect(badgeFor({ ...member, role: "bot", groups: ["21"] }, badges)).toBeNull();
    expect(badgeFor({ ...member, agent: true, groups: ["21"] }, badges)).toBeNull();
  });

  it("reads the setting as an object or its text, and gives nobody a badge for anything else", () => {
    expect(memberBadgesOf({ EMBER_MEMBER_BADGES: PMPRO }).badges).toHaveLength(4);
    expect(memberBadgesOf({ EMBER_MEMBER_BADGES: undefined })).toEqual({ team: null, badges: [] });
    expect(memberBadgesOf({ EMBER_MEMBER_BADGES: "{not json" })).toEqual({ team: null, badges: [] });
    expect(memberBadgesOf({ EMBER_MEMBER_BADGES: JSON.stringify({ badges: [{ label: "", groups: ["1"] }, { label: "X", groups: "1" }] }) }).badges).toEqual([]);
  });

  it("takes an unknown tone as gray, and cuts a long label", () => {
    const [badge] = memberBadgesOf({ EMBER_MEMBER_BADGES: JSON.stringify({ badges: [{ label: "A".repeat(40), tone: "red", groups: [6] }] }) }).badges;
    expect(badge).toEqual({ label: "A".repeat(24), tone: "gray", groups: ["6"] });
  });

  it("reads kept groups, and nothing else as groups", () => {
    expect(groupsIn('["6","21"]')).toEqual(["6", "21"]);
    expect(groupsIn(null)).toBeNull();
    expect(groupsIn("nope")).toBeNull();
    expect(groupsIn('{"6":true}')).toBeNull();
    expect(signInAccountsIn('[["https://a.example","1"],["x"]]')).toEqual([{ issuer: "https://a.example", subject: "1" }]);
    expect(signInAccountsIn(null)).toEqual([]);
  });
});

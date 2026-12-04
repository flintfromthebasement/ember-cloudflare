import { describe, expect, it } from "vitest";
import { badgeFor, groupsIn, memberBadgesOf } from "../src/member-badges";

// PMPro's levels on paidmembershipspro.com, highest first, as wrangler.jsonc gives them.
const PMPRO = {
  administrators: { label: "Team", tone: "blue" },
  badges: [
    { label: "Max", tone: "green", groups: ["21"] },
    { label: "VIP", tone: "violet", groups: ["16"] },
    { label: "Plus", tone: "amber", groups: ["20"] },
    { label: "Standard", tone: "gray", groups: ["6"] },
  ],
};
const badges = memberBadgesOf({ EMBER_MEMBER_BADGES: JSON.stringify(PMPRO) });
const member = { role: "member" as const, status: "active" as const, agent: false };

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

  it("gives administrators the team's badge, whatever their groups", () => {
    expect(badgeFor({ ...member, role: "administrator", groups: ["7"] }, badges)).toEqual({ label: "Team", tone: "blue", team: true });
    expect(badgeFor({ ...member, role: "administrator", groups: ["7"] }, memberBadgesOf({ EMBER_MEMBER_BADGES: JSON.stringify({ badges: PMPRO.badges }) }))).toBeNull();
  });

  it("gives none to anyone who isn't active, nor to bots and agents", () => {
    for (const status of ["suspended", "deactivated", "banned"] as const) expect(badgeFor({ ...member, status, groups: ["21"] }, badges)).toBeNull();
    expect(badgeFor({ ...member, role: "administrator", status: "suspended", groups: null }, badges)).toBeNull();
    expect(badgeFor({ ...member, role: "bot", groups: ["21"] }, badges)).toBeNull();
    expect(badgeFor({ ...member, agent: true, groups: ["21"] }, badges)).toBeNull();
  });

  it("reads the setting as an object or its text, and gives nobody a badge for anything else", () => {
    expect(memberBadgesOf({ EMBER_MEMBER_BADGES: PMPRO }).badges).toHaveLength(4);
    expect(memberBadgesOf({ EMBER_MEMBER_BADGES: undefined })).toEqual({ administrators: null, badges: [] });
    expect(memberBadgesOf({ EMBER_MEMBER_BADGES: "{not json" })).toEqual({ administrators: null, badges: [] });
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
  });
});

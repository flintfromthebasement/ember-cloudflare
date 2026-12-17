import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MemberBadge } from "./member-badge";

describe("MemberBadge", () => {
  it("titles a membership's badge with the membership, and the staff's with its label alone", () => {
    render(
      <>
        <MemberBadge badge={{ label: "Plus", tone: "amber" }} />
        <MemberBadge badge={{ label: "Team", tone: "blue", team: true }} />
      </>,
    );
    expect(screen.getByText("Plus")).toHaveAttribute("title", "Membership: Plus");
    expect(screen.getByText("Team")).toHaveAttribute("title", "Team");
  });
});

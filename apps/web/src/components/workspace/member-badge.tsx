import { useContext } from "react";
import type { DirectoryUser, MemberBadge as Badge, MemberBadgeTone, User } from "@ember/protocol";
import { PeopleContext } from "@/hooks/use-directory";
import { cn } from "@/lib/utils";

/** Each tone's ink, which the pill is a 14% tint of, darker in the light theme and lighter in the dark. */
const TONES: Record<MemberBadgeTone, string> = {
  blue: "text-blue-700 bg-blue-700/14 dark:text-blue-300 dark:bg-blue-300/14",
  green: "text-green-700 bg-green-700/14 dark:text-green-300 dark:bg-green-300/14",
  violet: "text-purple-700 bg-purple-700/14 dark:text-purple-300 dark:bg-purple-300/14",
  amber: "text-amber-700 bg-amber-700/14 dark:text-amber-300 dark:bg-amber-300/14",
  gray: "text-neutral-600 bg-neutral-600/14 dark:text-neutral-300 dark:bg-neutral-300/14",
};

/**
 * The membership badge after someone's name, such as "Team" or "Max", which the server gives from their
 * role and their groups at the single sign-on provider: a label in capitals at 10px on a pill of its
 * tone's tint, as the Agent badge is drawn. A pill is what keeps it apart from a name: anyone can type
 * "[Max]" into theirs, but no name has a background. Written after a space, so a screen reader says it as
 * a word of its own, with its title saying what it is.
 */
export function MemberBadge({ badge, className }: { badge: Badge; className?: string }) {
  return (
    <>
      {" "}
      <span
        // The administrators' badge says what they are here; the others, their membership.
        title={badge.team ? `${badge.label}: an administrator here` : `Membership: ${badge.label}`}
        data-member-badge={badge.tone}
        className={cn("inline-flex shrink-0 items-center rounded-full px-1.5 text-[10px] leading-4 font-semibold tracking-wider whitespace-nowrap uppercase", TONES[badge.tone], className)}
      >
        {badge.label}
      </span>
    </>
  );
}

/** The badge `user` has as the people directory lists them now, or nothing. */
export function MemberBadgeOf({ user, className }: { user: User & Pick<DirectoryUser, "badge">; className?: string }) {
  const badge = (useContext(PeopleContext).get(user.id) ?? user).badge;
  return badge ? <MemberBadge badge={badge} className={className} /> : null;
}

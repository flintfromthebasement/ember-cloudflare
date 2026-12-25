import { lazy, type ComponentType } from "react";
import { ReloadButton } from "@/components/reload-button";
import { isOutOfDate } from "@/lib/updates";

// The parts of the app that load as they're first shown, each in a file of its own. A tab left open as
// Ember is updated asks for one the update took away, and a connection can drop as one loads. React's
// `lazy` throws what went wrong as the part shows, which takes the rest of the page down with it, so
// these say so in the part's place instead.

/** Why a part of the app couldn't load. */
export interface Missing {
  /** Whether Ember has been updated since the page loaded, which takes the files before it away. */
  updated: boolean;
}

/** Works out why a part of the app couldn't load, and says what went wrong in the console, as React does for `lazy`. */
export async function whyMissing(error: unknown): Promise<Missing> {
  console.error("Could not load a part of Ember", error);
  return { updated: await isOutOfDate() };
}

/** Says, in the place of a part of the app that couldn't load, that it's missing, with a button that loads the page afresh. */
export function MissingPart({ updated, className }: Missing & { className?: string }) {
  return (
    <div className={className}>
      <p role="alert">
        {updated ? "Ember has been updated." : "Couldn't load this part of Ember."} <ReloadButton />
      </p>
    </div>
  );
}

/** React's `lazy`, but a part that can't load shows `MissingPart`, with `className`, in its place. */
export function lazyPart<Props extends object>(load: () => Promise<{ default: ComponentType<Props> }>, className?: string) {
  return lazy<ComponentType<Props>>(() =>
    load().catch(async (error: unknown) => {
      const missing = await whyMissing(error);
      return { default: () => <MissingPart {...missing} className={className} /> };
    }),
  );
}

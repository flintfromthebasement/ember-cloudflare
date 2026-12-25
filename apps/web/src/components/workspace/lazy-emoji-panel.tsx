import { Suspense, type ComponentProps } from "react";
import { lazyPart } from "@/components/lazy-part";

/** The picker's size, which it keeps while it loads, and where it can't. */
const PANEL = "flex h-[min(380px,60dvh)] w-[300px] items-center justify-center text-muted-foreground";

const EmojiPanel = lazyPart(() => import("./emoji-panel"), `${PANEL} p-6 text-center text-sm`);

/** The emoji picker (emoji-panel.tsx), which loads as the composer's or a hang's is first opened. */
export function LazyEmojiPanel(props: ComponentProps<typeof EmojiPanel>) {
  return (
    <Suspense
      fallback={
        <div className={PANEL}>
          <span className="spinner ps-[1.5em]">
            <span className="sr-only">Loading emoji…</span>
          </span>
        </div>
      }
    >
      <EmojiPanel {...props} />
    </Suspense>
  );
}

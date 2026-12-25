import { useState } from "react";
import { Xmark } from "@/components/icons/iconoir";
import { ReloadButton } from "@/components/reload-button";
import { useUpdated } from "@/hooks/use-updated";

// A tab left open as Ember is updated goes on running the Ember it loaded, so once it can tell, it says
// so, with a button that loads the page afresh once the page's guard lets it. It sits with the
// workspace's other notices.

/** Says Ember has been updated since this page loaded, with a button that reloads it, until it's closed. */
export function UpdatedNotice() {
  const updated = useUpdated();
  const [closed, setClosed] = useState(false);
  if (!updated || closed) return null;
  return (
    <div role="status" className="flex items-center gap-3 rounded-[10px] border bg-background py-1 ps-4 pe-1 shadow-[0_8px_24px_#00000012]">
      <p className="min-w-0">
        Ember has been updated. <ReloadButton />
      </p>
      <button type="button" aria-label="Close" onClick={() => setClosed(true)} className="flex size-11 flex-none items-center justify-center rounded-lg hover:bg-hover">
        <Xmark className="size-5" />
      </button>
    </div>
  );
}

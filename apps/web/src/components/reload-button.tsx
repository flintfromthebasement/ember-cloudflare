import { leave } from "@/hooks/use-route";
import { reloadPage } from "@/lib/page";

/** A button in a sentence, as a link is, that loads the page afresh once the page's guard lets it. */
export function ReloadButton() {
  const reload = () =>
    leave(async () => {
      reloadPage();
      return true;
    });
  return (
    <button type="button" onClick={reload} className="cursor-pointer font-medium whitespace-nowrap underline">
      Reload
    </button>
  );
}

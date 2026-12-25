import { ipcMain } from "electron";
import { ADD_SITE, type AddSiteOutcome } from "./add-site-bridge.ts";
import { PageWindow } from "./page-window.ts";

/**
 * The window that asks for a site's address, the one window the app opens on its first start, which
 * `add` adds the site from, opening its window. Its page can do nothing else.
 */
export class AddSiteWindow extends PageWindow {
  constructor(add: (typed: string) => Promise<AddSiteOutcome>) {
    super("add-site", { title: "Add a Server", width: 520, height: 600 });
    ipcMain.handle(ADD_SITE, async (event, typed: unknown) => {
      if (!this.sent(event) || typeof typed !== "string") throw new Error("Only the Add Site page adds sites");
      const outcome = await add(typed);
      if ("added" in outcome) this.close();
      return outcome;
    });
  }
}

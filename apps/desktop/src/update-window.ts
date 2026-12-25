import { ipcMain } from "electron";
import { PageWindow } from "./page-window.ts";
import { RESTART_TO_UPDATE, UPDATE_STATUS, type UpdateStatus } from "./update-bridge.ts";

/**
 * The window that shows how far a new version's download is, then asks whether to restart to install it,
 * which `restart` does. Closing it stops nothing: the version still downloads, and installs as the app quits.
 */
export class UpdateWindow extends PageWindow {
  #status: UpdateStatus | null = null;

  constructor(restart: () => void) {
    super("update", { title: "Updating Ember", width: 440, height: 144, minimizable: false });
    ipcMain.on(UPDATE_STATUS, (event) => {
      if (this.sent(event)) this.send(UPDATE_STATUS, this.#status);
    });
    ipcMain.on(RESTART_TO_UPDATE, (event) => {
      if (this.sent(event)) restart();
    });
  }

  /** Has it show how far the app is, now or as it next opens. */
  report(status: UpdateStatus): void {
    this.#status = status;
    this.send(UPDATE_STATUS, status);
  }
}

// What the app and the update window's page say to each other: the app tells the page how far it is in
// updating itself, and the page has it restart to install the new version.

/** The channel the page asks how far the app is on, as it opens, and the app answers on, then and as it gets further. */
export const UPDATE_STATUS = "update-status";
/** The channel the page has the app restart on. */
export const RESTART_TO_UPDATE = "restart-to-update";

/**
 * How far the app is in updating itself to `version`, as people see it: downloading it, holding it to
 * install, or restarting to. What it's received of a download, and the download's size, are in bytes, the
 * size null until the download's first bytes come.
 */
export type UpdateStatus =
  | { step: "downloading"; version: string; received: number; size: number | null }
  | { step: "ready"; version: string }
  | { step: "restarting"; version: string };

/** What the update window's preload gives its page, as `window.emberUpdate`. */
export interface UpdateBridge {
  /** Calls `listener` with how far the app is, now and whenever it gets further. */
  onStatus(listener: (status: UpdateStatus) => void): void;
  restart(): void;
}

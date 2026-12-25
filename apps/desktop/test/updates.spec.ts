import type { Page } from "@playwright/test";
import type { EventEmitter } from "node:events";
import path from "node:path";
import type { AppUpdates, Updater } from "../src/app-updates.ts";
import { fakeEmber } from "./fake-sites.ts";
import { expect, test, type App } from "./fixtures.ts";

// The window that shows a new version's download. Only a packaged app with a feed of its own downloads
// one, so here the app's own updating drives a made-up updater, which says what electron-updater's would.

const MAIN = path.join(import.meta.dirname, "..", "dist", "main.js");

/** What the tests keep in the app: its updating, the made-up updater, and what the app's message boxes said. */
interface Updating {
  updates: AppUpdates;
  updater: EventEmitter & { restarts: number };
  boxes: string[];
}

/** Has the app look for a new version, as Check for Updates… does, and find 0.9.0, whose window it returns. */
async function findVersion(app: App): Promise<Page> {
  await app.electron.firstWindow();
  const window = app.electron.waitForEvent("window");
  await app.electron.evaluate(({ dialog, Notification }, main) => {
    const { createRequire } = process.getBuiltinModule("node:module");
    const { EventEmitter } = process.getBuiltinModule("node:events");
    const { AppUpdates } = createRequire(main)("./app-updates.js") as typeof import("../src/app-updates.ts");
    const updater = Object.assign(new EventEmitter(), { restarts: 0, checkForUpdates: async () => null, quitAndInstall: () => void updater.restarts++ });
    const updates = new AppUpdates(updater as unknown as Updater);
    const boxes: string[] = [];
    dialog.showMessageBox = (async ({ message }: Electron.MessageBoxOptions) => (boxes.push(message), { response: 0 })) as typeof dialog.showMessageBox;
    // CI's machines can't all show one.
    Notification.isSupported = () => false;
    Object.assign(globalThis, { updates, updater, boxes });
    updates.lookByHand();
    updater.emit("checking-for-update");
    updater.emit("update-available", { version: "0.9.0" });
  }, MAIN);
  return window;
}

/** Has the made-up updater say `event`. */
const say = (app: App, event: string, info: object) =>
  app.electron.evaluate((_electron, [event, info]) => void (globalThis as unknown as Updating).updater.emit(event, info), [event, info] as const);

const downloaded = (app: App, transferred: number) => say(app, "download-progress", { transferred, total: 118_124_997 });

/** Does `act` and waits for it to close `window`, which can go before Playwright hears that `act` is done. */
const closeBy = (window: Page, act: () => Promise<void>) => Promise.all([window.waitForEvent("close"), act().catch(() => {})]);

/** How many times the app has set about restarting to install the version. */
const restarts = (app: App) => app.electron.evaluate(() => (globalThis as unknown as Updating).updater.restarts);

test("shows how far a new version's download is in a window of its own, then restarts the app from there to install it", async ({ app }) => {
  const window = await findVersion(app);
  await expect(window).toHaveTitle("Updating Ember");
  const bar = window.getByRole("progressbar", { name: "Downloading Ember 0.9.0 beta" });
  await expect(bar).not.toHaveAttribute("value");
  await expect(window.getByText("Starting the download…")).toBeVisible();
  await downloaded(app, 640_000);
  await expect(window.getByText("640 KB of 118.1 MB")).toBeVisible();
  await downloaded(app, 45_200_000);
  await expect(bar).toHaveAttribute("value", "45200000");
  await expect(bar).toHaveAttribute("max", "118124997");
  await expect(window.getByText("45.2 MB of 118.1 MB")).toBeVisible();
  // As View, Reload does.
  await window.reload();
  await expect(window.getByText("45.2 MB of 118.1 MB")).toBeVisible();
  await expect(window.getByRole("button")).toHaveCount(0);

  await say(app, "update-downloaded", { version: "0.9.0" });
  await expect(window.getByRole("heading")).toHaveText("Ember 0.9.0 beta is ready to install");
  await expect(window.getByRole("progressbar")).toHaveCount(0);
  // Only its own page can have the app restart.
  await app.electron.evaluate(({ BrowserWindow, ipcMain }) => {
    const { webContents } = BrowserWindow.getAllWindows().find((window) => window.getTitle() === "Add a Server")!;
    ipcMain.emit("restart-to-update", { sender: webContents, senderFrame: webContents.mainFrame });
  });
  expect(await restarts(app)).toBe(0);
  await expect(window.getByRole("button", { name: "Restart Now" })).toBeFocused();
  await window.keyboard.press("Enter");
  await expect(window.getByRole("heading")).toHaveText("Installing Ember 0.9.0 beta");
  await expect(window.getByRole("progressbar")).not.toHaveAttribute("value");
  await expect(window.getByRole("button")).toHaveCount(0);
  expect(await restarts(app)).toBe(1);
});

test("keeps downloading as its window closes, for the menu to show again, and leaves the version to install later when asked to", async ({ app }) => {
  const first = await findVersion(app);
  await app.close("Updating Ember");
  await expect.poll(() => first.isClosed()).toBe(true);
  await downloaded(app, 90_000_000);
  const [window] = await Promise.all([
    app.electron.waitForEvent("window"),
    app.electron.evaluate(() => {
      const item = (globalThis as unknown as Updating).updates.menuItem();
      if (item.label === "Downloading Update…") item.click?.({} as never, undefined, {} as never);
    }),
  ]);
  await expect(window.getByText("90.0 MB of 118.1 MB")).toBeVisible();

  await say(app, "update-downloaded", { version: "0.9.0" });
  await closeBy(window, () => window.getByRole("button", { name: "Later" }).click());
  expect(await restarts(app)).toBe(0);
  await expect.poll(() => app.titles("running")).toEqual(["Add a Server"]);
});

test("takes Escape as Later, but only once there's a version to install", async ({ app }) => {
  const window = await findVersion(app);
  await expect(window.getByRole("heading")).toHaveText("Downloading Ember 0.9.0 beta");
  await window.keyboard.press("Escape");
  await say(app, "update-downloaded", { version: "0.9.0" });
  await expect(window.getByRole("button", { name: "Later" })).toBeVisible();
  await closeBy(window, () => window.keyboard.press("Escape"));
  expect(await restarts(app)).toBe(0);
});

test("closes the window where the version can't be installed after all, saying so once", async ({ app }) => {
  const window = await findVersion(app);
  await say(app, "update-downloaded", { version: "0.9.0" });
  await window.getByRole("button", { name: "Restart Now" }).click();
  await expect(window.getByRole("heading")).toHaveText("Installing Ember 0.9.0 beta");
  const boxes = app.electron.evaluate(() => {
    const { updater, boxes } = globalThis as unknown as Updating;
    // Squirrel's error can come twice on a Mac: from Squirrel itself, then as the download's.
    const error = new Error("Could not get code signature for running application");
    updater.emit("error", error);
    updater.emit("error", error);
    return boxes;
  });
  expect(await boxes).toEqual(["Ember couldn't install the new version"]);
  await expect.poll(() => window.isClosed()).toBe(true);
});

test("asks for another site as the last one's removed, rather than leave only the update's window", async ({ app }) => {
  const fernwood = await fakeEmber("Fernwood");
  await app.add(await app.electron.firstWindow(), fernwood.origin);
  await findVersion(app);
  // The menu names the site only while its window's in front, where the update's comes once more as its page is ready.
  await expect(async () => {
    await app.clickMenu("Servers", "Fernwood");
    await app.clickMenu("Servers", "Remove Fernwood…");
  }).toPass();
  await expect.poll(() => app.titles("running")).toEqual(["Add a Server", "Updating Ember"]);
});

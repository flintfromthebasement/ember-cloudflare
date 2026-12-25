import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Updater } from "./app-updates.ts";
import type { UpdateStatus } from "./update-bridge.ts";

/** Electron's app, message boxes and notifications, as far as updates go. */
const electron = await vi.hoisted(async () => {
  const { EventEmitter } = await import("node:events");
  class FakeNotification extends EventEmitter {
    static isSupported = () => true;
    readonly options: { title: string; body: string };
    shown = false;
    constructor(options: { title: string; body: string }) {
      super();
      this.options = options;
      electron.notifications.push(this);
    }
    show() {
      this.shown = true;
    }
    close() {
      this.shown = false;
    }
  }
  const electron = {
    FakeNotification,
    notifications: [] as InstanceType<typeof FakeNotification>[],
    app: { isPackaged: true, getVersion: () => "0.2.0", runningUnderARM64Translation: false },
    openExternal: vi.fn(async (_url: string) => {}),
    /** The message boxes shown, and the button the person picks in each. */
    boxes: [] as { type: string; message: string; detail: string; buttons: string[] }[],
    picked: 0,
  };
  return electron;
});

vi.mock("electron", () => ({
  app: electron.app,
  shell: { openExternal: electron.openExternal },
  Notification: electron.FakeNotification,
  dialog: {
    showMessageBox: async (options: (typeof electron.boxes)[number]) => {
      electron.boxes.push(options);
      return { response: electron.picked };
    },
  },
}));

/** The window that shows a download, as the app's updates know it. The person can close it, or have another in front. */
const updateWindow = vi.hoisted(() => ({
  isOpen: false,
  isInFront: false,
  /** What it was told, in order. */
  told: [] as UpdateStatus[],
  /** Clicks Restart Now in it. */
  restart: () => {},
  show() {
    this.isOpen = this.isInFront = true;
  },
  close() {
    this.isOpen = this.isInFront = false;
  },
  report(status: UpdateStatus) {
    this.told.push(status);
  },
}));

vi.mock("./update-window.ts", () => ({
  UpdateWindow: function (restart: () => void) {
    return Object.assign(updateWindow, { restart });
  },
}));

const { AppUpdates, updateMode } = await import("./app-updates.ts");

/** electron-updater's updater, which says what it finds as it's told to here. */
function fakeUpdater() {
  return Object.assign(new EventEmitter(), {
    autoDownload: false,
    autoInstallOnAppQuit: false,
    checkForUpdates: vi.fn(async () => null),
    quitAndInstall: vi.fn(),
  });
}

let updater: ReturnType<typeof fakeUpdater>;
let updates: InstanceType<typeof AppUpdates>;

beforeEach(() => {
  electron.notifications.length = 0;
  electron.boxes.length = 0;
  electron.picked = 0;
  electron.openExternal.mockClear();
  updateWindow.close();
  updateWindow.told.length = 0;
  updater = fakeUpdater();
  updates = new AppUpdates(updater as unknown as Updater);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** What the item in the app's menu says, and whether it can be clicked. */
const item = () => ({ label: updates.menuItem().label, enabled: updates.menuItem().enabled ?? true });

/** Clicks the item in the app's menu. */
const clickItem = () => updates.menuItem().click?.({} as never, undefined, {} as never);

/** Lets what the app does once an answer comes, such as a message box's, happen. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const VERSION = { version: "0.3.0" };

describe("AppUpdates", () => {
  it("downloads and installs versions itself, as the app quits", () => {
    expect(updater.autoDownload).toBe(true);
    expect(updater.autoInstallOnAppQuit).toBe(true);
  });

  it("looks for a new version a little after the app starts, then every few hours", async () => {
    vi.useFakeTimers();
    updates.start();
    expect(updater.checkForUpdates).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(1);
    updater.emit("checking-for-update");
    updater.emit("update-not-available", { version: "0.2.0" });
    await vi.advanceTimersByTimeAsync(4 * 60 * 60_000);
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(2);
  });

  it("doesn't look again while it's downloading a version, nor once one's ready", async () => {
    vi.useFakeTimers();
    updates.start();
    await vi.advanceTimersByTimeAsync(30_000);
    updater.emit("checking-for-update");
    updater.emit("update-available", VERSION);
    await vi.advanceTimersByTimeAsync(4 * 60 * 60_000);
    updater.emit("update-downloaded", VERSION);
    await vi.advanceTimersByTimeAsync(4 * 60 * 60_000);
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(1);
  });

  it("shows in the app's menu where it is, and says in a notification once a version's ready", () => {
    expect(item()).toEqual({ label: "Check for Updates…", enabled: true });
    updater.emit("checking-for-update");
    expect(item()).toEqual({ label: "Checking for Updates…", enabled: false });
    updater.emit("update-available", VERSION);
    expect(item()).toEqual({ label: "Downloading Update…", enabled: true });
    updater.emit("update-downloaded", VERSION);
    expect(item()).toEqual({ label: "Restart to Update", enabled: true });
    expect(electron.notifications.map(({ options, shown }) => ({ title: options.title, shown }))).toEqual([{ title: "Ember 0.3.0 beta is ready to install", shown: true }]);
    expect(electron.boxes).toEqual([]);
    expect(updateWindow.isOpen).toBe(false);
  });

  it("restarts to install, from the notification or the menu", () => {
    updater.emit("update-downloaded", VERSION);
    electron.notifications[0]!.emit("click");
    expect(updater.quitAndInstall).toHaveBeenCalledTimes(1);
    clickItem();
    expect(updater.quitAndInstall).toHaveBeenCalledTimes(2);
  });

  it("calls its listeners as what the menu shows changes", () => {
    const changes: string[] = [];
    updates.onChange(() => changes.push(item().label!));
    updater.emit("checking-for-update");
    updater.emit("checking-for-update");
    updater.emit("update-not-available", { version: "0.2.0" });
    expect(changes).toEqual(["Checking for Updates…", "Check for Updates…"]);
  });

  it("tells the person they're up to date when they look by hand", () => {
    clickItem();
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(1);
    updater.emit("checking-for-update");
    updater.emit("update-not-available", { version: "0.2.0" });
    expect(electron.boxes).toMatchObject([{ message: "Ember is up to date", detail: "You have Ember 0.2.0 beta, the latest version." }]);
    // Told once: a look the app takes itself later says nothing.
    updater.emit("update-not-available", { version: "0.2.0" });
    expect(electron.boxes).toHaveLength(1);
  });

  it("shows how far the download is in its window when the person looks by hand, then asks to restart there instead of notifying", () => {
    updates.lookByHand();
    updater.emit("checking-for-update");
    expect(updateWindow.isOpen).toBe(false);
    updater.emit("update-available", VERSION);
    expect(updateWindow.isOpen).toBe(true);
    updater.emit("download-progress", { transferred: 40, total: 100 });
    updater.emit("download-progress", { transferred: 100, total: 100 });
    updater.emit("update-downloaded", VERSION);
    expect(updateWindow.told).toEqual([
      { step: "downloading", version: "0.3.0 beta", received: 0, size: null },
      { step: "downloading", version: "0.3.0 beta", received: 40, size: 100 },
      { step: "downloading", version: "0.3.0 beta", received: 100, size: 100 },
      { step: "ready", version: "0.3.0 beta" },
    ]);
    expect(electron.notifications).toEqual([]);
    expect(electron.boxes).toEqual([]);
    expect(updater.quitAndInstall).not.toHaveBeenCalled();
    updateWindow.restart();
    expect(updater.quitAndInstall).toHaveBeenCalledTimes(1);
    expect(updateWindow.told.at(-1)).toEqual({ step: "restarting", version: "0.3.0 beta" });
  });

  it("shows a download the app started itself only once the person picks it in the menu", () => {
    updater.emit("checking-for-update");
    updater.emit("update-available", VERSION);
    updater.emit("download-progress", { transferred: 40, total: 100 });
    expect(updateWindow.isOpen).toBe(false);
    clickItem();
    expect(updateWindow.isOpen).toBe(true);
    expect(updateWindow.told.at(-1)).toMatchObject({ received: 40, size: 100 });
  });

  it("notifies once the version's ready while its window is closed, or behind another, and leaves it so", () => {
    updates.lookByHand();
    updater.emit("update-available", VERSION);
    updateWindow.close();
    updater.emit("download-progress", { transferred: 40, total: 100 });
    updater.emit("update-downloaded", VERSION);
    expect(electron.notifications).toHaveLength(1);
    expect(updateWindow.isOpen).toBe(false);

    updateWindow.show();
    updateWindow.isInFront = false;
    updater.emit("update-downloaded", VERSION);
    expect(electron.notifications).toHaveLength(2);
    expect(updateWindow.isInFront).toBe(false);
  });

  it("says what went wrong when the person looked by hand, with the first line of the error, closing the window", () => {
    updates.lookByHand();
    updater.emit("checking-for-update");
    updater.emit("error", new Error("net::ERR_INTERNET_DISCONNECTED\nheaders: …"));
    expect(electron.boxes).toMatchObject([{ type: "warning", message: "Ember couldn't check for updates", detail: "Try again later. net::ERR_INTERNET_DISCONNECTED" }]);
    expect(item()).toEqual({ label: "Check for Updates…", enabled: true });

    updates.lookByHand();
    updater.emit("update-available", VERSION);
    updater.emit("error", new Error("sha512 checksum mismatch"));
    expect(electron.boxes.at(-1)).toMatchObject({ message: "Ember couldn't download the new version", detail: "Try again later. sha512 checksum mismatch" });
    expect(updateWindow.isOpen).toBe(false);
  });

  it("says once what went wrong with a version it was to install, though an error of Squirrel's can come twice on a Mac", () => {
    updates.lookByHand();
    updater.emit("update-available", VERSION);
    updater.emit("update-downloaded", VERSION);
    updateWindow.restart();
    const error = new Error("Could not get code signature for running application");
    updater.emit("error", error);
    updater.emit("error", error);
    expect(electron.boxes).toMatchObject([{ type: "warning", message: "Ember couldn't install the new version" }]);
    expect(updateWindow.isOpen).toBe(false);
  });

  it("says that a version couldn't be installed to someone who asked to restart, though its window's closed", () => {
    updater.emit("update-available", VERSION);
    updater.emit("update-downloaded", VERSION);
    clickItem();
    expect(updateWindow.isOpen).toBe(false);
    updater.emit("error", new Error("Could not get code signature for running application"));
    expect(electron.boxes).toMatchObject([{ message: "Ember couldn't install the new version" }]);
  });

  it("says what went wrong with a download it started itself to someone watching it", () => {
    updater.emit("update-available", VERSION);
    clickItem();
    updater.emit("error", new Error("offline"));
    expect(electron.boxes).toMatchObject([{ message: "Ember couldn't download the new version" }]);
  });

  it("says nothing of an error from a look it took itself", () => {
    updater.emit("checking-for-update");
    updater.emit("error", new Error("offline"));
    expect(electron.boxes).toEqual([]);
    expect(item().label).toBe("Check for Updates…");
  });

  it("looks again where a version it's downloaded can't be installed, as when Squirrel can't take it on a Mac", async () => {
    vi.useFakeTimers();
    updates.start();
    await vi.advanceTimersByTimeAsync(30_000);
    updater.emit("checking-for-update");
    updater.emit("update-available", VERSION);
    updater.emit("update-downloaded", VERSION);
    updater.emit("error", new Error("Could not get code signature for running application"));
    expect(electron.boxes).toEqual([]);
    expect(item()).toEqual({ label: "Check for Updates…", enabled: true });
    await vi.advanceTimersByTimeAsync(4 * 60 * 60_000);
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(2);
  });

  it("leaves no failed look or download unhandled, as the error event tells of each", async () => {
    updater.checkForUpdates.mockImplementationOnce(async () => ({ downloadPromise: Promise.reject(new Error("offline")) }) as never);
    updater.checkForUpdates.mockImplementationOnce(() => Promise.reject(new Error("offline")));
    updates.lookByHand();
    await settle();
    updates.lookByHand();
    await settle();
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(2);
  });
});

describe("packaged betas without an installation feed", () => {
  const check = vi.fn<typeof fetch>();
  const release = (version: string) => new Response(`version: ${version}\nfiles:\n  - url: https://example.com/untrusted\n`);

  beforeEach(() => {
    updates = new AppUpdates(null);
    check.mockReset();
    vi.stubGlobal("fetch", check);
  });

  it("checks after 30 seconds and every four hours, announcing each new version once without installing it", async () => {
    vi.useFakeTimers();
    check.mockResolvedValueOnce(release("0.10.0")).mockResolvedValueOnce(release("0.10.0")).mockResolvedValueOnce(release("1.0.0"));
    updates.start();
    await vi.advanceTimersByTimeAsync(29_999);
    expect(check).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(check).toHaveBeenCalledWith("https://update.nyllon.com/ember/mac/latest-mac.yml", expect.objectContaining({ redirect: "error" }));
    expect(electron.notifications[0]?.shown).toBe(true);
    await vi.advanceTimersByTimeAsync(8 * 60 * 60_000);
    expect(check).toHaveBeenCalledTimes(3);
    expect(electron.notifications.map(({ options }) => options.title)).toEqual(["Ember 0.10.0 beta is available", "Ember 1.0.0 is available"]);
    expect(electron.notifications.map((notification) => notification.shown)).toEqual([false, true]);
    expect(electron.boxes).toEqual([]);
    expect(electron.openExternal).not.toHaveBeenCalled();
    electron.picked = 1;
    electron.notifications[1]!.emit("click");
    expect(electron.boxes[0]?.message).toBe("Ember 1.0.0 is available");
    expect(item().label).toBe("Check for Updates…");
  });

  it("offers only the appropriate official link and waits for a click", async () => {
    check.mockResolvedValueOnce(release("0.3.0")).mockResolvedValueOnce(release("0.3.0"));
    electron.picked = 1;
    updates.lookByHand();
    updates.lookByHand();
    expect(item()).toEqual({ label: "Checking for Updates…", enabled: false });
    await settle();
    expect(check).toHaveBeenCalledTimes(1);
    expect(electron.boxes[0]?.message).toBe("Ember 0.3.0 beta is available");
    expect(electron.openExternal).not.toHaveBeenCalled();
    electron.picked = 0;
    updates.lookByHand();
    await settle();
    const url = process.platform === "darwin"
      ? `https://update.nyllon.com/ember/mac/Ember-mac-${process.arch}.dmg`
      : "https://github.com/NYLLON-SOFTWARE/ember/actions/workflows/desktop.yml?query=branch%3Amain";
    expect(electron.openExternal).toHaveBeenCalledExactlyOnceWith(url);
  });

  it("keeps checking after an outage and only opens the download prompt when the notification is clicked", async () => {
    vi.useFakeTimers();
    check.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(release("0.3.0"));
    updates.start();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(electron.boxes).toEqual([]);
    expect(item().enabled).toBe(true);
    await vi.advanceTimersByTimeAsync(4 * 60 * 60_000);
    electron.picked = 1;
    electron.notifications[0]!.emit("click");
    expect(electron.boxes[0]?.message).toBe("Ember 0.3.0 beta is available");
    expect(electron.openExternal).not.toHaveBeenCalled();
  });

  it.each(["0.1.9", "0.2.0"])("doesn't offer an older or equal version (%s)", async (version) => {
    check.mockResolvedValueOnce(release(version));
    updates.lookByHand();
    await settle();
    expect(electron.boxes[0]?.message).toBe("Ember is up to date");
    expect(electron.notifications).toEqual([]);
  });

  it("reports an unreadable feed only on request and keeps the menu usable", async () => {
    check.mockResolvedValueOnce(new Response("offline", { status: 503 })).mockResolvedValueOnce(release("bad"));
    for (let n = 0; n < 2; n++) {
      updates.lookByHand();
      await settle();
      expect(electron.boxes[n]).toMatchObject({ type: "warning", message: "Ember couldn't check for updates" });
      expect(item().enabled).toBe(true);
    }
  });
});

describe("updateMode", () => {
  const resources = fs.mkdtempSync(path.join(os.tmpdir(), "ember-resources-"));
  const original = (process as { resourcesPath?: string }).resourcesPath;

  beforeEach(() => {
    (process as { resourcesPath?: string }).resourcesPath = resources;
    electron.app.isPackaged = true;
  });

  afterEach(() => {
    (process as { resourcesPath?: string }).resourcesPath = original;
    electron.app.isPackaged = true;
    fs.rmSync(path.join(resources, "app-update.yml"), { force: true });
  });

  it("keeps packaged betas on their own installation feed when present", () => {
    fs.writeFileSync(path.join(resources, "app-update.yml"), "provider: generic\nurl: https://downloads.example.com/ember/mac\n");
    expect(updateMode()).toBe("install");
  });

  it("checks for updates in a packaged beta without a feed", () => {
    expect(updateMode()).toBe("check");
  });

  it("leaves stable builds without a feed alone", () => {
    vi.spyOn(electron.app, "getVersion").mockReturnValue("1.0.0");
    expect(updateMode()).toBeNull();
  });

  it("never contacts the feed when running from source", () => {
    electron.app.isPackaged = false;
    expect(updateMode()).toBeNull();
    fs.writeFileSync(path.join(resources, "app-update.yml"), "provider: generic\n");
    expect(updateMode()).toBeNull();
  });
});

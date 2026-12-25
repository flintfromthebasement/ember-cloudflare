import { BrowserWindow, nativeTheme, type BrowserWindowConstructorOptions, type IpcMainEvent, type IpcMainInvokeEvent } from "electron";
import path from "node:path";
import { pageAddress } from "./app-pages.ts";

/**
 * A window of the app's own, of one size, for its page `name`, which can do nothing but what its preload
 * of the same name gives it. It opens as it's first shown, and afresh once it's been closed.
 */
export class PageWindow {
  readonly #address: string;
  readonly #options: BrowserWindowConstructorOptions;
  #window: BrowserWindow | null = null;

  constructor(name: string, options: Pick<BrowserWindowConstructorOptions, "title" | "width" | "height" | "minimizable">) {
    this.#address = pageAddress(`${name}.html`);
    this.#options = {
      ...options,
      useContentSize: true,
      resizable: false,
      maximizable: false,
      fullscreenable: false,
      show: false,
      webPreferences: { preload: path.join(import.meta.dirname, "preload", `${name}.cjs`), sandbox: true, contextIsolation: true, nodeIntegration: false },
    };
  }

  /** Whether it's open, in front or not. */
  get isOpen(): boolean {
    return this.#window !== null;
  }

  /** Whether it's the window in front, of every app's. */
  get isInFront(): boolean {
    return this.#window?.isFocused() ?? false;
  }

  show(): void {
    this.#window ??= this.#open();
    this.#window.show();
    this.#window.focus();
  }

  close(): void {
    const window = this.#window;
    // It counts as closed at once, though it takes a moment to go.
    this.#window = null;
    window?.close();
  }

  /** Sends its page `value`, if it's open. */
  protected send(channel: string, value: unknown): void {
    this.#window?.webContents.send(channel, value);
  }

  /** Whether its page sent `event`, rather than any other the app shows. */
  protected sent(event: IpcMainEvent | IpcMainInvokeEvent): boolean {
    return event.sender === this.#window?.webContents && event.senderFrame?.url === this.#address;
  }

  #open(): BrowserWindow {
    const window = new BrowserWindow({ ...this.#options, backgroundColor: nativeTheme.shouldUseDarkColors ? "#1c1c1c" : "#fafafa" });
    window.webContents.on("will-navigate", (event) => event.preventDefault());
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.once("ready-to-show", () => window.show());
    window.on("closed", () => {
      if (this.#window === window) this.#window = null;
    });
    void window.loadURL(this.#address);
    return window;
  }
}

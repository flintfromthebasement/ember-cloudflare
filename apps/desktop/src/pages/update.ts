import type { UpdateBridge, UpdateStatus } from "../update-bridge.ts";

// The update window's page: it shows how far the app is in updating itself, and once the new version's
// there to install, asks whether to restart now. Later closes the window, as Escape does.

declare global {
  interface Window {
    emberUpdate: UpdateBridge;
  }
}

const title = document.querySelector("h1")!;
const bar = document.querySelector("progress")!;
const detail = document.querySelector("p")!;
const choices = document.querySelector<HTMLElement>(".choices")!;
const later = document.querySelector<HTMLButtonElement>("#later")!;
const restart = document.querySelector<HTMLButtonElement>("#restart")!;

window.emberUpdate.onStatus((status) => {
  const ready = status.step === "ready";
  say(title, titleOf(status));
  say(detail, detailOf(status));
  fill(status);
  bar.hidden = ready;
  choices.hidden = !ready;
  // So that Return restarts, as in a message box, with no ring around the button until the keyboard is used.
  // TypeScript's own types don't have `focusVisible` yet.
  if (ready) restart.focus({ focusVisible: false } as FocusOptions);
});

restart.addEventListener("click", () => window.emberUpdate.restart());
later.addEventListener("click", () => window.close());
addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !choices.hidden) window.close();
});

/** Puts `text` in `element`, unless it's there already, which a screen reader would say again. */
function say(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

/** Fills the bar as far as the download is, or has it move from end to end where that isn't known. */
function fill(status: UpdateStatus): void {
  if (status.step === "downloading" && status.size !== null) {
    bar.max = status.size;
    bar.value = status.received;
  } else {
    bar.removeAttribute("value");
  }
}

function titleOf({ step, version }: UpdateStatus): string {
  switch (step) {
    case "downloading":
      return `Downloading Ember ${version}`;
    case "ready":
      return `Ember ${version} is ready to install`;
    case "restarting":
      return `Installing Ember ${version}`;
  }
}

function detailOf(status: UpdateStatus): string {
  switch (status.step) {
    case "downloading":
      return status.size === null ? "Starting the download…" : `${sizeOf(status.received)} of ${sizeOf(status.size)}`;
    case "ready":
      return "Restart Ember to install it now, or it installs as Ember next quits.";
    case "restarting":
      return "Ember restarts in a moment.";
  }
}

/** `bytes` as Ember gives a file's size: in whole KB under a megabyte, which a download of only what's changed can be, and in MB from there. */
const sizeOf = (bytes: number) => (bytes < 1_000_000 ? `${Math.ceil(bytes / 1000)} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`);

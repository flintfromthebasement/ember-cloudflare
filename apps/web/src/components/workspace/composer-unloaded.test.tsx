import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isOutOfDate } from "@/lib/updates";
import { installRecording } from "@/test-recording";
import { Composer } from "./composer";

// The composer where what it loads as it's needed can't load, as in a tab left open since before Ember was
// updated, whose files the update took away: the editor, and the clips' recorders.
vi.mock("./rich-text-editor", () => {
  throw new TypeError("Failed to fetch dynamically imported module");
});
vi.mock("./pages", () => {
  throw new TypeError("Failed to fetch dynamically imported module");
});
vi.mock("@/lib/updates", () => ({ isOutOfDate: vi.fn() }));

const showComposer = () =>
  render(<Composer roomId="r1" roomName="general" userId="u1" typing={[]} disabled={false} onSend={vi.fn()} onSendFiles={vi.fn()} />);

beforeEach(() => {
  vi.mocked(isOutOfDate).mockResolvedValue(true);
  vi.spyOn(console, "error").mockImplementation(() => {});
  installRecording();
});

afterEach(() => {
  Reflect.deleteProperty(navigator, "mediaDevices");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("A composer whose parts can't load", () => {
  it("says Ember has been updated in the editor's place, keeping the rest of the card", async () => {
    showComposer();
    expect(await screen.findByRole("alert")).toHaveTextContent("Ember has been updated. Reload");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Attach" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Send Message" })).toBeInTheDocument();
  });

  it("says a clip's recorder couldn't load above the card, which stays as it was", async () => {
    showComposer();
    await screen.findByRole("alert");
    vi.mocked(isOutOfDate).mockResolvedValue(false);

    await userEvent.click(screen.getByRole("button", { name: "Record audio clip" }));
    expect(await screen.findByText("Couldn't load this part of Ember.")).toBeInTheDocument();
    expect(screen.getAllByRole("alert").map((alert) => alert.textContent)).toEqual(["Couldn't load this part of Ember. Reload", "Ember has been updated. Reload"]);
    expect(screen.getByRole("button", { name: "Attach" })).toBeEnabled();
  });
});

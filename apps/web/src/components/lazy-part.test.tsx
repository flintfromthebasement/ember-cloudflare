import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { guardLeaving } from "@/hooks/use-route";
import { reloadPage } from "@/lib/page";
import { isOutOfDate } from "@/lib/updates";
import { lazyPart } from "./lazy-part";

vi.mock("@/lib/page", () => ({ reloadPage: vi.fn() }));
vi.mock("@/lib/updates", () => ({ isOutOfDate: vi.fn() }));

const Greeting = ({ name }: { name: string }) => <p>Hello, {name}</p>;
const unloaded = new TypeError("Failed to fetch dynamically imported module: https://ember.example/assets/greeting-BVs-iubR.js");

/** Shows a page with a part that `load` loads. */
function show(load: () => Promise<{ default: typeof Greeting }>) {
  const Part = lazyPart(load, "p-4");
  render(
    <>
      <h1>general</h1>
      <Suspense fallback="Loading…">
        <Part name="Ada" />
      </Suspense>
    </>,
  );
}

beforeEach(() => {
  vi.mocked(isOutOfDate).mockResolvedValue(false);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("lazyPart", () => {
  it("shows the part once it has loaded", async () => {
    show(async () => ({ default: Greeting }));
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(await screen.findByText("Hello, Ada")).toBeInTheDocument();
    expect(console.error).not.toHaveBeenCalled();
  });

  it("says Ember has been updated in the place of a part whose file the update took away, leaving the rest of the page", async () => {
    vi.mocked(isOutOfDate).mockResolvedValue(true);
    show(() => Promise.reject(unloaded));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Ember has been updated. Reload");
    expect(alert.parentElement).toHaveClass("p-4");
    expect(screen.getByRole("heading", { name: "general" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Reload" }));
    expect(reloadPage).toHaveBeenCalledOnce();
  });

  it("says it couldn't load where Ember is as it was, as when the connection drops, and why in the console", async () => {
    show(() => Promise.reject(unloaded));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load this part of Ember. Reload");
    expect(vi.mocked(console.error).mock.calls.flat()).toContain(unloaded);
  });

  it("asks the page's guard before it reloads, so a hang isn't left unasked", async () => {
    const release = guardLeaving(() => true);
    show(() => Promise.reject(unloaded));
    await userEvent.click(await screen.findByRole("button", { name: "Reload" }));
    expect(reloadPage).not.toHaveBeenCalled();
    release();
  });
});

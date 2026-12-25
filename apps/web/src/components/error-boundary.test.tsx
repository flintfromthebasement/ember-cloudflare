import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { reloadPage } from "@/lib/page";
import { ErrorBoundary } from "./error-boundary";

vi.mock("@/lib/page", () => ({ reloadPage: vi.fn() }));

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("ErrorBoundary", () => {
  it("shows the app while nothing goes wrong", () => {
    render(<ErrorBoundary>The workspace</ErrorBoundary>);
    expect(screen.getByText("The workspace")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("says something went wrong once the app can't render, rather than leaving the page blank, and reloads it when asked", async () => {
    // React says what went wrong there.
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = new Error("Cannot read properties of undefined");
    const Broken = () => {
      throw error;
    };
    render(
      <ErrorBoundary>
        <Broken />
      </ErrorBoundary>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong.");
    expect(logged.mock.calls.flat()).toContain(error);

    await userEvent.click(screen.getByRole("button", { name: "Reload" }));
    expect(reloadPage).toHaveBeenCalledOnce();
  });
});

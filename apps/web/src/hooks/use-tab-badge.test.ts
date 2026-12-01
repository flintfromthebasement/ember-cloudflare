import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTabBadge } from "./use-tab-badge";
import { useTitle } from "./use-title";

// jsdom decodes no pictures and draws nothing, so these stand in for the browser's decoding and canvas:
// each icon drawn answers a data URL naming the picture it was drawn from.

/** The addresses of the pictures drawn on, in order. */
let drawn: string[];
/** Whether the browser refuses to decode the pictures. */
let undecodable: boolean;

const dotted = (src: string) => `data:image/png;dotted,${src}`;

beforeEach(() => {
  drawn = [];
  undecodable = false;
  document.title = "general";
  document.head.querySelectorAll('link[rel="icon"]').forEach((link) => link.remove());
  HTMLImageElement.prototype.decode = vi.fn(function (this: HTMLImageElement) {
    return undecodable ? Promise.reject(new DOMException("The source image cannot be decoded.", "EncodingError")) : Promise.resolve();
  });
  let last = "";
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    () =>
      ({
        drawImage: (image: HTMLImageElement) => {
          last = image.getAttribute("src")!;
          drawn.push(last);
        },
        beginPath: () => {},
        arc: () => {},
        fill: () => {},
      }) as unknown as CanvasRenderingContext2D,
  );
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockImplementation(() => dotted(last));
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** Adds a page icon at `href`, as index.html has. */
function icon(href: string): HTMLLinkElement {
  const link = document.createElement("link");
  link.rel = "icon";
  link.setAttribute("href", href);
  document.head.append(link);
  return link;
}

describe("Tab badge", () => {
  it("counts the unread conversations before the page's title, again as the count changes, and takes the count off at 0", () => {
    const { rerender } = renderHook(({ count }) => useTabBadge(count), { initialProps: { count: null as number | null } });
    expect(document.title).toBe("general");

    rerender({ count: 2 });
    expect(document.title).toBe("(2) general");
    rerender({ count: 3 });
    expect(document.title).toBe("(3) general");
    rerender({ count: 0 });
    expect(document.title).toBe("general");
  });

  it("leaves the tab as it is while the count is unknown", () => {
    const link = icon("/account/logo?size=small");
    renderHook(() => useTabBadge(null));
    expect(document.title).toBe("general");
    expect(link.getAttribute("href")).toBe("/account/logo?size=small");
    expect(drawn).toEqual([]);
  });

  it("keeps the count on each title a page sets, and off the title a page puts back as it goes", async () => {
    renderHook(() => useTabBadge(4));
    expect(document.title).toBe("(4) general");

    const room = renderHook(({ title }) => useTitle(title), { initialProps: { title: "random" } });
    await waitFor(() => expect(document.title).toBe("(4) random"));
    room.rerender({ title: "design" });
    await waitFor(() => expect(document.title).toBe("(4) design"));

    // The page puts back the title it found, which had the count on it.
    room.unmount();
    await waitFor(() => expect(document.title).toBe("(4) general"));
    expect(document.title).not.toMatch(/\(4\) \(4\)/);
  });

  it("takes the count off a title a page puts back after the count has cleared, which it kept while the count was on", async () => {
    const badge = renderHook(({ count }) => useTabBadge(count), { initialProps: { count: 1 as number | null } });
    const search = renderHook(() => useTitle("Search"));
    await waitFor(() => expect(document.title).toBe("(1) Search"));

    badge.rerender({ count: 0 });
    expect(document.title).toBe("Search");
    // Search puts back the title it found, "(1) general".
    search.unmount();
    await waitFor(() => expect(document.title).toBe("general"));
  });

  it("forgets the titles it wrote once the workspace closes, so a page's own title like one isn't taken for it", () => {
    const first = renderHook(() => useTabBadge(2));
    expect(document.title).toBe("(2) general");
    first.unmount();

    document.title = "(2) general";
    renderHook(() => useTabBadge(1));
    expect(document.title).toBe("(1) (2) general");
  });

  it("takes the count off when the workspace closes, leaving the page's own title", async () => {
    const badge = renderHook(() => useTabBadge(1));
    document.title = "Search";
    await waitFor(() => expect(document.title).toBe("(1) Search"));

    badge.unmount();
    expect(document.title).toBe("Search");
  });

  it("leaves a page's title that only looks like a count alone", () => {
    document.title = "(2) weird room";
    const { rerender } = renderHook(({ count }) => useTabBadge(count), { initialProps: { count: 1 } });
    expect(document.title).toBe("(1) (2) weird room");
    rerender({ count: 0 });
    expect(document.title).toBe("(2) weird room");
  });

  it("puts a dot on the page's icon while anything is unread, without drawing it again as the count changes, and takes it off at 0", async () => {
    const link = icon("/account/logo?v=1&size=small");
    const { rerender } = renderHook(({ count }) => useTabBadge(count), { initialProps: { count: 1 } });
    await waitFor(() => expect(link.getAttribute("href")).toBe(dotted("/account/logo?v=1&size=small")));

    rerender({ count: 5 });
    expect(drawn).toEqual(["/account/logo?v=1&size=small"]);

    rerender({ count: 0 });
    expect(link.getAttribute("href")).toBe("/account/logo?v=1&size=small");
  });

  it("dots every icon the page lists", async () => {
    const png = icon("/logos/app-icon-48.png");
    const svg = icon("/logos/app-icon.svg");
    renderHook(() => useTabBadge(1));
    await waitFor(() => expect(svg.getAttribute("href")).toBe(dotted("/logos/app-icon.svg")));
    expect(png.getAttribute("href")).toBe(dotted("/logos/app-icon-48.png"));
  });

  it("dots the logo the icon is pointed at meanwhile, and points it back at that logo at 0", async () => {
    const link = icon("/account/logo?v=1&size=small");
    const { rerender } = renderHook(({ count }) => useTabBadge(count), { initialProps: { count: 2 } });
    await waitFor(() => expect(link.getAttribute("href")).toBe(dotted("/account/logo?v=1&size=small")));

    // An administrator uploads a new logo, which App points the icon at.
    link.setAttribute("href", "/account/logo?v=2&size=small");
    await waitFor(() => expect(link.getAttribute("href")).toBe(dotted("/account/logo?v=2&size=small")));

    rerender({ count: 0 });
    expect(link.getAttribute("href")).toBe("/account/logo?v=2&size=small");
  });

  it("takes an icon it drew that App points the icon back at for the one it was drawn on, so the dot comes off at 0", async () => {
    const link = icon("/logos/stock.png");
    const { rerender } = renderHook(({ count }) => useTabBadge(count), { initialProps: { count: 1 } });
    await waitFor(() => expect(link.getAttribute("href")).toBe(dotted("/logos/stock.png")));
    // An administrator uploads a logo, App saving the dotted icon as the one to point back at, then removes it.
    link.setAttribute("href", "/account/logo?v=2&size=small");
    await waitFor(() => expect(link.getAttribute("href")).toBe(dotted("/account/logo?v=2&size=small")));
    link.setAttribute("href", dotted("/logos/stock.png"));
    await waitFor(() => expect(drawn).toEqual(["/logos/stock.png", "/account/logo?v=2&size=small", "/logos/stock.png"]));
    await waitFor(() => expect(link.getAttribute("href")).toBe(dotted("/logos/stock.png")));

    rerender({ count: 0 });
    expect(link.getAttribute("href")).toBe("/logos/stock.png");
  });

  it("leaves an icon it can't draw on as it is, still counting in the title", async () => {
    undecodable = true;
    const link = icon("/account/logo?size=small");
    const { rerender } = renderHook(({ count }) => useTabBadge(count), { initialProps: { count: 2 } });
    expect(document.title).toBe("(2) general");
    await waitFor(() => expect(HTMLImageElement.prototype.decode).toHaveBeenCalled());
    await Promise.resolve();
    expect(link.getAttribute("href")).toBe("/account/logo?size=small");

    rerender({ count: 0 });
    expect(link.getAttribute("href")).toBe("/account/logo?size=small");
  });

  it("leaves the icon as it is when the count clears before the dot is drawn", async () => {
    let decoded!: () => void;
    HTMLImageElement.prototype.decode = vi.fn(() => new Promise<void>((resolve) => (decoded = resolve)));
    const link = icon("/account/logo?size=small");
    const { rerender } = renderHook(({ count }) => useTabBadge(count), { initialProps: { count: 1 } });
    await waitFor(() => expect(HTMLImageElement.prototype.decode).toHaveBeenCalled());

    rerender({ count: 0 });
    decoded();
    await new Promise((resolve) => setTimeout(resolve));
    expect(link.getAttribute("href")).toBe("/account/logo?size=small");
  });
});

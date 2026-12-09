import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useAccountLogo } from "./use-account-logo";

const LOGO = "/account/logo?v=20261017120000";

/** The page's icons and Apple touch icon links, as index.html has them. */
beforeEach(() => {
  document.head.insertAdjacentHTML(
    "beforeend",
    '<link rel="icon" type="image/png" sizes="48x48" href="/logos/app-icon-48.png"><link rel="icon" type="image/svg+xml" href="/logos/app-icon.svg"><link rel="apple-touch-icon" href="/logos/apple-touch-icon.png">',
  );
});

afterEach(() => {
  for (const link of document.head.querySelectorAll("link")) link.remove();
});

const icons = () => document.head.querySelectorAll('link[rel="icon"]');
const pngIcon = () => icons()[0]!;
const svgIcon = () => icons()[1]!;
const touchIcon = () => document.head.querySelector('link[rel="apple-touch-icon"]')!;

/** Expects the page's icons to be Ember's own, as index.html has them. */
function expectEmbersIcons() {
  expect(pngIcon()).toHaveAttribute("href", "/logos/app-icon-48.png");
  expect(pngIcon()).toHaveAttribute("type", "image/png");
  expect(pngIcon()).toHaveAttribute("sizes", "48x48");
  expect(svgIcon()).toHaveAttribute("href", "/logos/app-icon.svg");
  expect(svgIcon()).toHaveAttribute("type", "image/svg+xml");
  expect(touchIcon()).toHaveAttribute("href", "/logos/apple-touch-icon.png");
}

describe("Workspace logo", () => {
  it("keeps the deployment's own icons whatever the logo", () => {
    const { rerender, unmount } = renderHook(({ logo }) => useAccountLogo(logo), { initialProps: { logo: null as string | null } });
    expectEmbersIcons();
    rerender({ logo: LOGO });
    expectEmbersIcons();
    rerender({ logo: "/account/logo?v=20261017130000" });
    expectEmbersIcons();
    unmount();
    expectEmbersIcons();
  });
});

describe("Custom CSS", () => {
  it("marks the page's body account-has-logo while the workspace has a logo", () => {
    const { rerender, unmount } = renderHook(({ logo }) => useAccountLogo(logo), { initialProps: { logo: LOGO as string | null } });
    expect(document.body).toHaveClass("account-has-logo");
    rerender({ logo: null });
    expect(document.body).not.toHaveClass("account-has-logo");
    rerender({ logo: LOGO });
    unmount();
    expect(document.body).not.toHaveClass("account-has-logo");
  });
});

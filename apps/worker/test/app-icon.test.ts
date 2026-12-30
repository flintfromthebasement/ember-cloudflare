import { beforeEach, describe, expect, it } from "vitest";
import type { Env } from "../src/env";
import { apiWith, freshDeploy } from "./support";

// The app's icon: the deployment's own, at EMBER_APP_ICONS, or the workspace's logo.

const png = (n: number) => Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, n);

/** The built app's files: Ember's stock icons, and a deployment's own in /logos/acme. */
const files: Record<string, Uint8Array> = {
  "/logos/app-icon.png": png(1),
  "/logos/app-icon-192.png": png(2),
  "/logos/acme/app-icon.png": png(11),
  "/logos/acme/app-icon-192.png": png(12),
  "/logos/acme/apple-touch-icon.png": png(13),
};

const builtFiles = {
  fetch: async (input: Request | string | URL) => {
    const file = files[new URL(input instanceof Request ? input.url : input).pathname];
    return file ? new Response(file, { headers: { "Content-Type": "image/png" } }) : new Response("Not found", { status: 404 });
  },
} as unknown as Fetcher;

const withLogo = (path: string, init?: RequestInit<IncomingRequestCfProperties>) => apiWith({ ASSETS: builtFiles }, path, init);
const withOwnIcons = (path: string, init?: RequestInit<IncomingRequestCfProperties>) =>
  apiWith({ ASSETS: builtFiles, EMBER_APP_ICONS: "/logos/acme/", EMBER_APP_ICON_MASKABLE: undefined } as Partial<Env>, path, init);

const bytesOf = async (body: { arrayBuffer(): Promise<ArrayBuffer> }) => new Uint8Array(await body.arrayBuffer());

beforeEach(freshDeploy);

describe("App icon", () => {
  it("is the workspace's logo without EMBER_APP_ICONS, checked every time rather than kept five minutes", async () => {
    const large = await withLogo("/app-icon");
    expect(large.status).toBe(200);
    expect(await bytesOf(large)).toEqual(files["/logos/app-icon.png"]);
    expect(large.headers.get("Cache-Control")).toBe("no-cache");
    expect(await bytesOf(await withLogo("/app-icon?size=small"))).toEqual(files["/logos/app-icon-192.png"]);
    expect(await bytesOf(await withLogo("/app-icon?size=touch"))).toEqual(files["/logos/app-icon.png"]);
    expect(await bytesOf(await withLogo("/favicon.ico"))).toEqual(files["/logos/app-icon-192.png"]);
    expect(await bytesOf(await withLogo("/apple-touch-icon.png"))).toEqual(files["/logos/app-icon.png"]);
  });

  it("is the deployment's own icon of each size with EMBER_APP_ICONS, at the well-known addresses too", async () => {
    const large = await withOwnIcons("/app-icon");
    expect(await bytesOf(large)).toEqual(files["/logos/acme/app-icon.png"]);
    expect(large.headers.get("Content-Type")).toBe("image/png");
    expect(large.headers.get("Cache-Control")).toBe("no-cache");
    expect(await bytesOf(await withOwnIcons("/app-icon?size=small"))).toEqual(files["/logos/acme/app-icon-192.png"]);
    expect(await bytesOf(await withOwnIcons("/app-icon?size=touch"))).toEqual(files["/logos/acme/apple-touch-icon.png"]);
    expect(await bytesOf(await withOwnIcons("/favicon.ico"))).toEqual(files["/logos/acme/app-icon-192.png"]);
    expect(await bytesOf(await withOwnIcons("/apple-touch-icon.png"))).toEqual(files["/logos/acme/apple-touch-icon.png"]);
    expect(await bytesOf(await withOwnIcons("/apple-touch-icon-precomposed.png"))).toEqual(files["/logos/acme/apple-touch-icon.png"]);
  });

  it("tells a browser whose copy is current that it is, answers HEAD without the image, and 404 to anything else", async () => {
    const etag = (await withOwnIcons("/app-icon")).headers.get("ETag")!;
    const unchanged = await withOwnIcons("/app-icon", { headers: { "If-None-Match": etag } });
    expect(unchanged.status).toBe(304);
    expect(unchanged.headers.get("Cache-Control")).toBe("no-cache");
    const head = await withOwnIcons("/app-icon", { method: "HEAD" });
    expect(head.status).toBe(200);
    expect(await head.text()).toBe("");
    expect((await withOwnIcons("/app-icon", { method: "DELETE" })).status).toBe(404);
  });

  it("names the deployment's own icons in the manifest, none of them maskable", async () => {
    const manifest = (await (await withOwnIcons("/webmanifest.json")).json()) as { icons: Array<{ src: string; sizes: string; purpose?: string }> };
    expect(manifest.icons).toEqual([
      { src: "/logos/acme/app-icon-192.png", type: "image/png", sizes: "192x192" },
      { src: "/logos/acme/app-icon.png", type: "image/png", sizes: "512x512" },
    ]);
  });

  it("includes maskable deployment icons in the manifest when EMBER_APP_ICON_MASKABLE is enabled", async () => {
    const manifest = (await (
      await apiWith({ ASSETS: builtFiles, EMBER_APP_ICONS: "/logos/acme/", EMBER_APP_ICON_MASKABLE: "1" } as Partial<Env>, "/webmanifest.json")
    ).json()) as { icons: Array<{ src: string; sizes: string; purpose?: string }> };
    expect(manifest.icons).toEqual([
      { src: "/logos/acme/app-icon-192.png", type: "image/png", sizes: "192x192" },
      { src: "/logos/acme/app-icon.png", type: "image/png", sizes: "512x512" },
      { src: "/logos/acme/app-icon-192-maskable.png", type: "image/png", sizes: "192x192", purpose: "maskable" },
      { src: "/logos/acme/app-icon-maskable.png", type: "image/png", sizes: "512x512", purpose: "maskable" },
    ]);
  });
});

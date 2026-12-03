import { showAccountLogo } from "./account-logo";
import type { Env } from "./env";
import { notFound } from "./error-pages";
import { etagOf, isFresh } from "./etag";
import { urlOf } from "./request-url";

// The app's icon: the installed app's, the pages' favicon and Apple touch icon, and pushes'. It's the
// deployment's own, from the built app's files at EMBER_APP_ICONS, when it has one, so the app can look
// different from the workspace's logo that the pages inside it show; otherwise it's the logo.

/** Checked every time, so pages never show an icon a change has replaced, as the logo's 5-minute copies can. */
const CACHE_CONTROL = "no-cache";

/** Which icon: the 512-pixel one, the 192-pixel one, or the Apple touch icon. */
export type AppIconSize = "large" | "small" | "touch";

/** The files at EMBER_APP_ICONS, for each size. */
export const APP_ICON_FILES: Record<AppIconSize, string> = { large: "app-icon.png", small: "app-icon-192.png", touch: "apple-touch-icon.png" };

/** Whether `pathname` is the app icon's. */
export const isAppIconPath = (pathname: string) => pathname === "/app-icon";

/** The folder of the built app's files that holds the deployment's own icons, such as /logos/acme, or null when the logo is the icon. */
export const appIconsOf = (env: Env): string | null => env.EMBER_APP_ICONS?.trim().replace(/\/+$/, "") || null;

/** The size `?size=small` or `?size=touch` asks for, or the large one. */
const sizeOf = (request: Request): AppIconSize => {
  const size = urlOf(request).searchParams.get("size");
  return size === "small" || size === "touch" ? size : "large";
};

/**
 * `GET /app-icon`, with `?size=small` or `?size=touch`: the deployment's own icon of that size, or
 * the workspace's logo (the touch icon is the large one then), or `size` when given.
 */
export async function showAppIcon(request: Request, env: Env, size: AppIconSize = sizeOf(request)): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") return notFound(request);
  const folder = appIconsOf(env);
  if (!folder) {
    const logo = await showAccountLogo(request, env, size === "small");
    const headers = new Headers(logo.headers);
    headers.set("Cache-Control", CACHE_CONTROL);
    return new Response(logo.body, { status: logo.status, headers });
  }
  const file = await env.ASSETS.fetch(new URL(`${folder}/${APP_ICON_FILES[size]}`, request.url));
  if (!file.ok) throw new Error(`The app icon ${folder}/${APP_ICON_FILES[size]} answered ${file.status}`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const etag = await etagOf(bytes);
  const headers = new Headers({ ETag: etag, "Cache-Control": CACHE_CONTROL });
  if (isFresh(request, etag)) return new Response(null, { status: 304, headers });
  headers.set("Content-Type", "image/png");
  return new Response(request.method === "HEAD" ? null : bytes, { headers });
}

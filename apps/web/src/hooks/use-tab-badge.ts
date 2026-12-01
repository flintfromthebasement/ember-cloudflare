import { useCallback, useEffect, useState } from "react";
import { isInRoom, type Message, type RoomId, type ServerFrame } from "@ember/protocol";

/**
 * Shows `count` in the browser tab, as `useAppBadge` shows it on an installed app's icon: "(3) " before
 * the page's title and a dot on the page's icon, or neither at 0. Null, while the sidebar loads, leaves
 * the tab as it is. Pages name the tab themselves (`useTitle`) and App points the icon at the workspace's
 * logo, so the badge goes on whatever they set, and comes off whatever they set back.
 */
export function useTabBadge(count: number | null): void {
  useEffect(() => (count === null ? undefined : badgeTitle(count)), [count]);
  useEffect(() => forgetTitles, []);
  const dotted = count !== null && count > 0;
  useEffect(() => (dotted ? badgeIcons() : undefined), [dotted]);
}

/** Whether the tab is out of sight, or its window out of focus, so that a message on screen goes unseen. */
export const isAway = () => document.visibilityState === "hidden" || !document.hasFocus();

/**
 * Whether `message`, new in the room on screen, is one the tab badge counts while the tab is away: one
 * someone else wrote that reaches the room's timeline, as those the server marks a room unread for.
 */
export const countsWhileAway = (message: Message, meId: string) => message.creator.id !== meId && isInRoom(message);

/**
 * Tells, of each frame a room's socket brings, whether it brings a message `countsWhileAway` counts: a new
 * one, or one of those a socket that connected again catches up on or is welcomed with, which are new only
 * when written after the newest the room had brought, the rest being edits or history. `newest` is when the newest message the timeline
 * holds was written as it starts listening, or null for none.
 */
export function arrivals(meId: string, newest: string | null): (frame: ServerFrame) => boolean {
  const counts = (message: Message) => countsWhileAway(message, meId);
  const isNew = (message: Message) => newest === null || message.createdAt > newest;
  const saw = (messages: Message[]) => {
    for (const message of messages) if (newest === null || message.createdAt > newest) newest = message.createdAt;
  };
  return (frame) => {
    switch (frame.type) {
      case "message.created":
        saw([frame.message]);
        return counts(frame.message);
      case "resumed": {
        const brings = frame.messages.some((message) => isNew(message) && counts(message));
        saw(frame.messages);
        return brings;
      }
      // A room that lets the socket in afresh brings its newest page: new only past what it had brought, if anything.
      case "welcome": {
        const brings = newest !== null && frame.messages.some((message) => isNew(message) && counts(message));
        saw(frame.messages);
        return brings;
      }
      default:
        return false;
    }
  };
}

export interface MissedHere {
  /** Whether a message came in room `roomId`, the one on screen, while the tab was away, until it's back. */
  missed: boolean;
  /** Tells of a message `countsWhileAway` counts, come in room `roomId` as the tab shows it. */
  arrived: (roomId: RoomId) => void;
}

/**
 * Follows the messages that come in the room on screen, `roomId`, while the tab is away (`isAway`), which
 * the unread conversations never count, being the room on screen, until the tab is shown and focused again.
 */
export function useMissedHere(roomId: RoomId | null): MissedHere {
  const [missedIn, setMissedIn] = useState<RoomId | null>(null);
  useEffect(() => {
    if (missedIn === null) return;
    const back = () => {
      if (!isAway()) setMissedIn(null);
    };
    // The tab may have come back before this listens.
    back();
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
    };
  }, [missedIn]);
  const arrived = useCallback((roomId: RoomId) => {
    if (isAway()) setMissedIn(roomId);
  }, []);
  return { missed: missedIn !== null && missedIn === roomId, arrived };
}

/** The titles the badge has written, each with the page's title it was written over, newest last. */
const written = new Map<string, string>();
/** How many of them it keeps: enough for a page to put back the title it found, badged or not. */
const MAX_WRITTEN = 50;

/** The page's title, without a badge the tab badge wrote on it. */
const pageTitle = () => written.get(document.title) ?? document.title;

/**
 * Puts "(count) " before the page's title, and again on each title a page sets while it's there, until
 * the answered function takes it off. At 0 it keeps taking the count off the titles pages put back,
 * which they kept while it was on.
 */
function badgeTitle(count: number): () => void {
  const apply = () => {
    const page = pageTitle();
    const title = count > 0 ? `(${count}) ${page}` : page;
    if (document.title === title) return;
    if (count > 0) {
      written.delete(title);
      written.set(title, page);
      if (written.size > MAX_WRITTEN) written.delete(written.keys().next().value!);
    }
    document.title = title;
  };
  apply();
  // A page setting the title replaces the text of <title>, or adds the element.
  const observer = new MutationObserver(apply);
  observer.observe(document.head, { subtree: true, childList: true, characterData: true });
  return () => {
    observer.disconnect();
    document.title = pageTitle();
  };
}

/** Forgets the titles the badge wrote, once the workspace that counts is gone, so none is taken for one later. */
function forgetTitles(): void {
  written.clear();
}

/** Puts a dot on each of the page's icons until the answered function takes it off. */
function badgeIcons(): () => void {
  const stops = [...document.head.querySelectorAll<HTMLLinkElement>('link[rel="icon"]')].map(badgeIcon);
  return () => stops.forEach((stop) => stop());
}

/**
 * Points `link` at its icon with a dot drawn on it, and draws the dot again on any icon it's pointed at
 * meanwhile, until the answered function points it back. An icon that can't be drawn on stays as it is.
 */
function badgeIcon(link: HTMLLinkElement): () => void {
  // An icon the badge drew, which App can point the link back at, stands for the one it was drawn on.
  const sourceOf = (href: string | null) => (href === null ? null : (drawnOn.get(href) ?? href));
  let source = sourceOf(link.getAttribute("href"));
  let drawn: string | null = null;
  let stopped = false;
  const draw = async () => {
    const from = source;
    const icon = from === null ? null : await withDot(from).catch(() => null);
    // The icon may have changed, or the badge come off, while it was drawn.
    if (stopped || from === null || from !== source || icon === null) return;
    drawn = icon;
    drawnOn.set(icon, from);
    if (drawnOn.size > MAX_DRAWN) drawnOn.delete(drawnOn.keys().next().value!);
    link.setAttribute("href", icon);
  };
  const observer = new MutationObserver(() => {
    const href = link.getAttribute("href");
    if (href === drawn) return;
    source = sourceOf(href);
    drawn = null;
    void draw();
  });
  observer.observe(link, { attributes: true, attributeFilter: ["href"] });
  void draw();
  return () => {
    stopped = true;
    observer.disconnect();
    if (drawn !== null && link.getAttribute("href") === drawn && source !== null) link.setAttribute("href", source);
  };
}

/** The icons the badge has drawn, each with the address of the icon it was drawn on, newest last. */
const drawnOn = new Map<string, string>();
/** How many of them it keeps: a few logos' worth. */
const MAX_DRAWN = 10;

/** The side of the icon drawn, in pixels: twice a tab's 16, for screens that draw it at 2x. */
const ICON_SIZE = 32;
/** The dot's color: the palette's destructive red, which shows on light and dark tabs alike. */
const dotColor = () => getComputedStyle(document.documentElement).getPropertyValue("--destructive").trim() || "#b91c1c";

/**
 * The icon at `src` with a dot at its top right, cut out of it by a clear ring so it reads on any logo,
 * as a PNG data URL, or null where the browser can't draw.
 */
export async function withDot(src: string): Promise<string | null> {
  const image = new Image();
  image.src = src;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = ICON_SIZE;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(image, 0, 0, ICON_SIZE, ICON_SIZE);
  const radius = ICON_SIZE * 0.22;
  const center = ICON_SIZE - radius - 1;
  context.globalCompositeOperation = "destination-out";
  context.beginPath();
  context.arc(center, ICON_SIZE - center, radius + 2, 0, 2 * Math.PI);
  context.fill();
  context.globalCompositeOperation = "source-over";
  context.fillStyle = dotColor();
  context.beginPath();
  context.arc(center, ICON_SIZE - center, radius, 0, 2 * Math.PI);
  context.fill();
  return canvas.toDataURL("image/png");
}

import type { Account, Card, Me, Message } from "@ember/protocol";
import { bodyFromPlainText, OPENGRAPH_EMBED_CONTENT_TYPE, previewContent } from "@ember/richtext/dom";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlashProvider } from "@/components/flash";
import { AccountContext, useAccount } from "@/hooks/use-account";
import { ScrollIntoViewContext } from "@/hooks/use-scroll-into-view";
import { initialRoomState } from "@/lib/room-state";
import { marksFor } from "@/lib/search";
import { MessageItem, type ThreadPlace } from "./message-item";
import { MessageList } from "./message-list";
import { SearchMarks } from "./search-marks";

// Collapse long messages: where the workspace has it on, a message's text past Lines shown, and four
// more, folds behind Show more, in rooms and threads alike. jsdom lays nothing out, so a message there
// is as many lines tall as it has paragraphs and line breaks, 22px each.

const ada: Me = { id: "u1", name: "Ada", administrator: false };

/** Text of `count` lines, Line 1 to Line `count`. */
const linesOf = (count: number) => Array.from({ length: count }, (_, index) => `Line ${index + 1}`).join("\n");

/** A message from Ada whose text is `plainText`, as typed. */
const message = (plainText: string, overrides: Partial<Message> = {}): Message => ({
  id: "m1",
  clientMessageId: "c1",
  roomId: "general",
  creator: { id: ada.id, name: ada.name },
  body: bodyFromPlainText(plainText),
  plainText,
  mentions: [],
  createdAt: "2026-10-12T10:00:00.000Z",
  updatedAt: "2026-10-12T10:00:00.000Z",
  editedAt: null,
  boosts: [],
  ...overrides,
});

const actions = { boost: vi.fn(() => true), unboost: vi.fn(() => true), edit: vi.fn(() => true), remove: vi.fn(() => true), unpreview: vi.fn(() => true), click: vi.fn(() => Promise.resolve(true)) };
const editors = { open: vi.fn(), close: vi.fn(), returnFocus: vi.fn(), attach: vi.fn(), reply: vi.fn() };
const panel: ThreadPlace = { roomName: "general", direct: false };

/** The workspace as `changes` has it, the rest as it is before first run. */
function Workspace({ changes, children }: { changes: Partial<Account>; children: ReactNode }) {
  return <AccountContext value={{ ...useAccount(), ...changes }}>{children}</AccountContext>;
}

interface Shown {
  collapse?: boolean;
  lines?: number;
  focused?: boolean;
  editing?: boolean;
  threaded?: boolean;
  thread?: ThreadPlace;
  marks?: RegExp | null;
}

/**
 * Shows `m` in a row that answers a tap of its own, as a phone's may, in a workspace that collapses long
 * messages after 16 lines unless `options` says otherwise. `change` shows it again with other options, as
 * the workspace socket or the room would.
 */
function show(m: Message, options: Shown = {}) {
  const tapped = vi.fn();
  let change: (options: Shown) => void = () => {};
  function Row() {
    const [{ collapse = true, lines = 16, focused = false, editing = false, threaded = false, thread, marks = null }, set] = useState(options);
    change = (next) => set((shown) => ({ ...shown, ...next }));
    return (
      <FlashProvider workspace>
        <Workspace changes={{ collapseLongMessages: collapse, collapseLongMessagesLines: lines }}>
          <SearchMarks value={marks}>
            <div onClick={tapped}>
              <MessageItem message={m} me={ada} threaded={threaded} editing={editing} actions={actions} editors={editors} thread={thread} focused={focused} />
            </div>
          </SearchMarks>
        </Workspace>
      </FlashProvider>
    );
  }
  render(<Row />);
  return { tapped, change: (next: Shown) => act(() => change(next)), user: userEvent.setup() };
}

/** A link preview of Basecamp's page, as the composer adds one. */
function basecampPreview(): string {
  const attachment = document.createElement("action-text-attachment");
  attachment.setAttribute("content-type", OPENGRAPH_EMBED_CONTENT_TYPE);
  attachment.setAttribute("content", previewContent({ href: "https://basecamp.com/", filename: "Basecamp", description: "Calm" }));
  return attachment.outerHTML;
}

/**
 * Lays a message's text out as a browser would, roughly: 22px a line, by its paragraphs and line breaks, and
 * 120px a link preview's card in it.
 */
function layOutText() {
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
    if (!this.classList.contains("message-content")) return 0;
    const cards = this.querySelectorAll("a[href='https://basecamp.com/']").length;
    const lines = [...this.querySelectorAll("p, br")].filter((line) => !line.closest(".\\@container")).length;
    return lines * 22 + cards * 120;
  });
}

const showMore = () => screen.queryByRole("button", { name: "Show more" });
const showLess = () => screen.queryByRole("button", { name: "Show less" });

/** The part of the message Show more and Show less fold and open. */
const foldedPart = (button: HTMLElement) => document.getElementById(button.getAttribute("aria-controls")!)!;

/** Whether the message's text is folded: cut to `lines` lines and faded out. */
const isFolded = (button: HTMLElement, lines = 16) => {
  const part = foldedPart(button);
  return part.style.maxHeight === `${lines * 22}px` && part.className.includes("mask-image");
};

beforeEach(() => {
  vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("Collapse long messages", () => {
  it("shows every message whole while the workspace has it off, as it is until an administrator turns it on", () => {
    show(message(linesOf(60)), { collapse: false });
    expect(screen.getByText("Line 60", { exact: false })).toBeInTheDocument();
    expect(showMore()).toBeNull();
  });

  it("leaves a message whole that runs no more than four lines past those it shows, so Show more never hides only a line or two", () => {
    show(message(linesOf(20)));
    expect(showMore()).toBeNull();
  });

  it("folds a longer one behind Show more, which opens it to Show less, which folds it again, bringing its top back into view", async () => {
    const { user } = show(message(linesOf(21)));
    const more = showMore()!;
    expect(more).toHaveAttribute("aria-expanded", "false");
    expect(more).toHaveAttribute("type", "button");
    expect(isFolded(more)).toBe(true);
    // Folded, its text is all still there to select, copy and search.
    expect(foldedPart(more)).toHaveTextContent("Line 21");

    await user.click(more);
    const less = showLess()!;
    expect(less).toBe(more);
    expect(less).toHaveAttribute("aria-expanded", "true");
    expect(foldedPart(less).style.maxHeight).toBe("");
    expect(foldedPart(less).className).not.toContain("mask-image");
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();

    await user.click(less);
    expect(showMore()).toHaveAttribute("aria-expanded", "false");
    expect(isFolded(showMore()!)).toBe(true);
    await vi.waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "nearest" }));
    expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts[0]).toBe(screen.getByRole("article"));
  });

  it("follows Lines shown as the workspace changes it, and the switch as it's turned off", () => {
    const { change } = show(message(linesOf(30)));
    expect(isFolded(showMore()!)).toBe(true);
    change({ lines: 6 });
    expect(isFolded(showMore()!, 6)).toBe(true);
    change({ lines: 26 });
    expect(showMore()).toBeNull();
    change({ lines: 16, collapse: false });
    expect(showMore()).toBeNull();
    change({ collapse: true });
    expect(showMore()).not.toBeNull();
  });

  it("folds a reply in a thread's panel, and a follow-up in its column of the message's grid, as it does a message in the room", async () => {
    const { change, user } = show(message(linesOf(25), { parentId: "m0" }), { thread: panel });
    expect(isFolded(showMore()!)).toBe(true);
    await user.click(showMore()!);
    expect(showLess()).not.toBeNull();

    // A follow-up, as a reply that follows another of Ada's in the panel is.
    change({ threaded: true });
    const fold = showLess()!.parentElement!;
    expect(fold).toHaveClass("col-start-1", "row-start-1");
  });

  it("folds by the height the browser lays it out at, in its own line height", () => {
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("message-content") ? 600 : 0;
    });
    const computed = window.getComputedStyle.bind(window);
    vi.spyOn(window, "getComputedStyle").mockImplementation((element, pseudo) => {
      const style = computed(element, pseudo);
      if (element.classList.contains("message-content")) style.lineHeight = "24px";
      return style;
    });
    // One paragraph, which wraps to 25 lines of 24px, where 20 would show whole.
    show(message("A paragraph that wraps"), { lines: 16 });
    expect(foldedPart(showMore()!).style.maxHeight).toBe(`${16 * 24}px`);
  });

  it("never folds a message of nothing but emoji, however large they show", () => {
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(2000);
    show(message("🎉🎉🎉🎉🎉🎉🎉🎉🎉🎉🎉🎉🎉🎉🎉🎉🎉🎉🎉🎉"));
    expect(showMore()).toBeNull();
  });

  it("shows whole a message a search's results mark something in, so its marks never fold away, and folds one they don't", () => {
    const { change } = show(message(`${linesOf(30)}\nThe deploy finished`), { marks: marksFor(["deploy"]) });
    expect(showMore()).toBeNull();
    expect(screen.getByText("deploy").tagName).toBe("MARK");
    change({ marks: marksFor(["release"]) });
    expect(showMore()).not.toBeNull();
  });

  it("opens the message a permalink goes to, which Show less still folds, and opens it again as a permalink goes to it again", async () => {
    const { change, user } = show(message(linesOf(30)), { focused: true });
    expect(showLess()).toHaveAttribute("aria-expanded", "true");
    await user.click(showLess()!);
    expect(showMore()).not.toBeNull();
    change({ focused: false });
    expect(showMore()).not.toBeNull();
    change({ focused: true });
    expect(showLess()).not.toBeNull();
  });

  it("never folds a message while it's edited, folding it again once it's saved", async () => {
    const { change } = show(message(linesOf(30)), { editing: true });
    expect(await screen.findByRole("textbox", { name: "Edit message" })).toBeInTheDocument();
    expect(showMore()).toBeNull();
    change({ editing: false });
    expect(showMore()).not.toBeNull();
  });

  it("opens as the keyboard reaches a link in what's folded away, but not one in the lines it shows", async () => {
    const body = `<p><a href="https://example.com/agenda">agenda</a></p>${bodyFromPlainText(linesOf(30))}<p><a href="https://example.com/notes">notes</a></p>`;
    const { user } = show(message(linesOf(32), { body }));
    const [agenda, notes] = [screen.getByRole("link", { name: "agenda" }), screen.getByRole("link", { name: "notes" })];
    // Folded, its first line shows and its last is out of sight, below the fold.
    const fold = foldedPart(showMore()!);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return this === notes ? new DOMRect(0, 700, 40, 22) : this === fold ? new DOMRect(0, 0, 600, 352) : new DOMRect(0, 0, 40, 22);
    });
    while (document.activeElement !== agenda) await user.tab();
    expect(showMore()).not.toBeNull();
    while (document.activeElement !== notes) await user.tab();
    expect(showLess()).not.toBeNull();
  });

  it("doesn't pass Show more's or Show less's press on to the message, which a tap may open the thread of", async () => {
    const { tapped, user } = show(message(linesOf(30)));
    await user.click(showMore()!);
    await user.click(showLess()!);
    expect(tapped).not.toHaveBeenCalled();
  });

  it("folds only the text, leaving a bot's cards and the thread's summary under it", () => {
    const card: Card = { source: "attachment", parts: [{ kind: "text", html: "<p>web is live</p>" }] };
    show(message(linesOf(30), { cards: [card], thread: { count: 2, latestAt: "2026-10-12T11:00:00.000Z", people: [] } }));
    const part = foldedPart(showMore()!);
    expect(within(part).queryByText("web is live")).toBeNull();
    expect(screen.getByText("web is live")).toBeInTheDocument();
    expect(part.contains(screen.getByRole("link", { name: /2 replies/ }))).toBe(false);
  });

  it("shows a long message's link previews whole under its folded text", () => {
    show(message(linesOf(30), { body: `${bodyFromPlainText(linesOf(30))}${basecampPreview()}<div>${basecampPreview()}</div>` }));
    const part = foldedPart(showMore()!);
    const cards = screen.getAllByRole("link", { name: "Basecamp" });
    expect(cards).toHaveLength(2);
    for (const card of cards) expect(part.contains(card)).toBe(false);
    // Under the text and its Show more.
    expect(showMore()!.compareDocumentPosition(cards[0]!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("doesn't count a message's link previews toward how long it is", () => {
    layOutText();
    // 18 lines of text, within the 16 shown and 4 more, though with its two cards it's taller than 20 lines.
    show(message(linesOf(18), { body: `${bodyFromPlainText(linesOf(18))}${basecampPreview()}${basecampPreview()}` }));
    expect(screen.getAllByRole("link", { name: "Basecamp" })).toHaveLength(2);
    expect(showMore()).toBeNull();
  });

  it("shows a message that's only a link as its preview, with nothing to fold", () => {
    layOutText();
    show(message("https://basecamp.com/", { body: `<p><a href="https://basecamp.com/">https://basecamp.com/</a></p>${basecampPreview()}` }));
    const article = screen.getByRole("article");
    expect(within(article).getByRole("link", { name: "Basecamp" })).toBeInTheDocument();
    expect(article.querySelectorAll(".message-content")).toHaveLength(1);
    expect(showMore()).toBeNull();
  });

  it("opens as the browser scrolls what's folded into view, as its Find does to show a match, and starts at its top folded again", async () => {
    const { user } = show(message(linesOf(30)));
    const part = foldedPart(showMore()!);
    act(() => {
      part.scrollTop = 120;
      part.dispatchEvent(new Event("scroll"));
    });
    expect(showLess()).not.toBeNull();
    await user.click(showLess()!);
    expect(isFolded(showMore()!)).toBe(true);
    expect(part.scrollTop).toBe(0);
  });

  it("has the timeline leave the message to open and fold from its top, until the change has settled", async () => {
    const settled = vi.fn();
    const opened = vi.fn(() => settled);
    const user = userEvent.setup();
    render(
      <Workspace changes={{ collapseLongMessages: true }}>
        <ScrollIntoViewContext value={opened}>
          <MessageItem message={message(linesOf(30))} me={ada} threaded={false} editing={false} actions={null} editors={editors} />
        </ScrollIntoViewContext>
      </Workspace>,
    );
    await user.click(showMore()!);
    expect(opened).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(settled).toHaveBeenCalledTimes(1));
  });
});

describe("Collapse long messages in a room's timeline", () => {
  it("opens the message a permalink goes to, and keeps the others folded", () => {
    const messages = [message(linesOf(30), { id: "m1", clientMessageId: "c1" }), message(linesOf(30), { id: "m2", clientMessageId: "c2" })];
    render(
      <Workspace changes={{ collapseLongMessages: true }}>
        <MessageList
          roomName="general"
          invitation={null}
          onDismissInvitation={vi.fn()}
          state={{ ...initialRoomState, status: "open", messages, focus: { messageId: "m1" } }}
          me={ada}
          actions={actions}
          editing={new Set()}
          editors={editors}
          onLoadOlder={vi.fn()}
          onLoadNewer={vi.fn()}
          onJumpToNewest={vi.fn(() => true)}
        />
      </Workspace>,
    );
    const [linked, other] = screen.getAllByRole("article");
    expect(within(linked!).getByRole("button", { name: "Show less" })).toBeInTheDocument();
    expect(within(other!).getByRole("button", { name: "Show more" })).toBeInTheDocument();
  });
});

import type { Message, NewWorkspace, ServerFrame } from "@ember/protocol";
import { OPENGRAPH_EMBED_CONTENT_TYPE } from "@ember/richtext";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { previewAttachment } from "../src/assistant/answers";
import { MAX_KEPT_UNPREVIEWED } from "../src/store";
import { api, connect, cookieOf, freshDeploy, freshRoom, origin, post, roomSql, searchSql, settle, shown, type Session, type Socket } from "./support";

// The room previews a message's first link when the composer didn't, as Slack does after a message is sent:
// for a link typed rather than pasted, or sent before its preview came.

beforeEach(freshDeploy);

afterEach(() => {
  vi.restoreAllMocks();
});

/** A page with a preview, at http://www.example.com/. */
const PAGE =
  '<meta property="og:url" content="https://example.com/"><meta property="og:title" content="Example"><meta property="og:description" content="An example page."><meta property="og:image" content="https://example.com/card.png">';

/** Another page with a preview, at http://www.example.org/. */
const OTHER_PAGE = '<meta property="og:title" content="Another example"><meta property="og:description" content="Another page.">';

/** Stands in for the Internet, where every name is at one public address and http://www.example.com/ and http://www.example.org/ have previews. */
function internet() {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = new URL(new Request(input, init).url);
    if (url.hostname === "cloudflare-dns.com") return Response.json({ Status: 0, Answer: url.searchParams.get("type") === "A" ? [{ type: 1, data: "93.184.216.34" }] : [] });
    if (url.href === "http://www.example.com/") return new Response(PAGE, { headers: { "Content-Type": "text/html" } });
    if (url.href === "http://www.example.org/") return new Response(OTHER_PAGE, { headers: { "Content-Type": "text/html" } });
    if (url.href === "https://example.com/card.png") return new Response(null, { headers: { "Content-Type": "image/png" } });
    return new Response("not found", { status: 404 });
  });
}

/** The pages fetched since `internet` stood in for the Internet, but DNS lookups. */
const fetched = () =>
  vi
    .mocked(globalThis.fetch)
    .mock.calls.map(([input]) => (input instanceof Request ? input.url : String(input)))
    .filter((url) => !url.includes("cloudflare-dns.com"));

/** The next change `client` hears to message `id`. */
async function updated(client: Socket, id: string): Promise<Extract<ServerFrame, { type: "message.updated" }>> {
  for (;;) {
    const frame = await client.next("message.updated");
    if (frame.message.id === id) return frame;
  }
}

const previewOf = (message: Message) => message.body.includes(OPENGRAPH_EMBED_CONTENT_TYPE);

/** Every change `client` has heard to message `id` that gave it a preview, read or not. */
const previewedIn = (client: Socket, id: string) =>
  client.log.filter((frame) => frame.type === "message.updated" && frame.message.id === id && previewOf(frame.message));

/** Sets Ember up afresh, with Ada as its administrator, signed in. */
async function administrator(): Promise<Session> {
  const ada = { name: "Ada Lovelace", emailAddress: "ada@example.com", password: "analytical engine" };
  const response = await api("/api/first_run", { method: "POST", body: JSON.stringify(ada) });
  expect(response.status).toBe(201);
  return { user: shown(((await response.json()) as NewWorkspace).user), cookie: cookieOf(response) };
}

/** Sends `body` as the composer does once its writer took the previews of `unpreviewed` out, and waits for the room to confirm it. */
async function postUnpreviewed(client: Socket, body: string, unpreviewed: string[]): Promise<Message> {
  const clientMessageId = crypto.randomUUID();
  client.send({ type: "message.create", clientMessageId, body, unpreviewed });
  for (;;) {
    const { message } = await client.next("message.created");
    if (message.clientMessageId === clientMessageId) return message;
  }
}

/** A message with the preview of http://www.example.com/ below it, as the composer sends one. */
const PREVIEWED = `<p>Read http://www.example.com/</p>${previewAttachment({ url: "https://example.com/", title: "Example", description: "An example page.", image: null })}`;

describe("Previews the room adds", () => {
  it("previews the first link of a message sent without a preview, after it's sent, without marking it edited", async () => {
    internet();
    const room = await freshRoom("typed-link");
    const [ada, grace] = [await connect(room, "Ada"), await connect(room, "Grace")];
    const message = await post(ada, '<p>Read <a href="http://www.example.com/">http://www.example.com/</a> before Friday</p>');
    expect(previewOf(message)).toBe(false);

    const { message: previewed } = await updated(grace, message.id);
    expect(previewed.body).toContain("Example");
    expect(previewed.body).toContain("https://example.com/card.png");
    expect(previewed.plainText).toContain("Read http://www.example.com/ before Friday");
    expect(previewed.editedAt).toBeNull();
  });

  it("leaves a message the composer previewed, and links to Ember itself", async () => {
    internet();
    const room = await freshRoom("previewed-link");
    const ada = await connect(room, "Ada");
    const preview = previewAttachment({ url: "http://www.example.com/", title: "Example", description: "An example page.", image: null });
    await post(ada, `<p>http://www.example.com/</p>${preview}`);
    await post(ada, `<p>See ${origin}/rooms/${room}</p>`);
    await settle(ada);
    expect(fetched()).toEqual([]);
  });

  it("previews a message saved again without one, as editing it does", async () => {
    const room = await freshRoom("edited-link");
    const ada = await connect(room, "Ada");
    // Sent while the page couldn't be reached, so it has no preview yet.
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
    const message = await post(ada, "<p>http://www.example.com/</p>");
    await settle(ada);
    vi.restoreAllMocks();

    internet();
    ada.send({ type: "message.update", messageId: message.id, body: message.body });
    expect(previewOf((await updated(ada, message.id)).message)).toBe(true);
  });
});

describe("Previews taken out", () => {
  // Kim's post on chat.paidmembershipspro.com, 2026-12-03: she took a link's preview out of the composer,
  // and the room previewed the link once the message had gone, as it previews any message without one.
  it("doesn't preview a link whose preview its writer took out of the composer, but still previews another message's", async () => {
    internet();
    const room = await freshRoom("taken-out");
    const [ada, grace] = [await connect(room, "Ada"), await connect(room, "Grace")];
    const unpreviewed = await postUnpreviewed(ada, "<p>Read http://www.example.com/</p>", ["http://www.example.com/", "https://example.com/"]);
    // Sent after it, and previewed after the room would have previewed the first, which takes longer.
    const other = await post(ada, "<p>And http://www.example.org/</p>");
    expect((await updated(grace, other.id)).message.body).toContain("Another example");
    await settle(ada, grace);
    expect(previewedIn(grace, unpreviewed.id)).toEqual([]);
    expect(fetched()).not.toContain("http://www.example.com/");
  });

  it("previews another link in a message whose first link's preview was taken out", async () => {
    internet();
    const room = await freshRoom("taken-out-first");
    const ada = await connect(room, "Ada");
    const message = await postUnpreviewed(ada, "<p>http://www.example.com/ and http://www.example.org/</p>", ["http://www.example.com/"]);
    const { message: previewed } = await updated(ada, message.id);
    expect(previewed.body).toContain("Another example");
    expect(previewed.body).not.toContain("An example page.");
  });

  it("doesn't take a late preview from the tab of a link whose preview was taken out", async () => {
    internet();
    const room = await freshRoom("taken-out-late");
    const ada = await connect(room, "Ada");
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
    const message = await postUnpreviewed(ada, "<p>http://www.example.com/</p>", ["https://example.com/"]);
    ada.send({ type: "message.preview", clientMessageId: message.clientMessageId, preview: { url: "https://example.com/", title: "Example", description: "", image: null } });
    await settle(ada);
    expect(ada.pending("message.updated")).toEqual([]);
  });

  it("lets a message's writer take its preview out, for everyone at once, without marking it edited, for good", async () => {
    internet();
    const room = await freshRoom("x-on-preview");
    const [ada, grace] = [await connect(room, "Ada"), await connect(room, "Grace")];
    const message = await post(ada, PREVIEWED);
    expect(previewOf(message)).toBe(true);

    ada.send({ type: "message.unpreview", messageId: message.id, url: "https://example.com/" });
    const { message: unpreviewed } = await updated(grace, message.id);
    expect(previewOf(unpreviewed)).toBe(false);
    expect(unpreviewed.plainText).toBe("Read http://www.example.com/");
    expect(unpreviewed.editedAt).toBeNull();
    expect((await updated(ada, message.id)).message).toEqual(unpreviewed);

    // Editing it again doesn't bring it back.
    ada.send({ type: "message.update", messageId: message.id, body: "<p>Read http://www.example.com/ today</p>" });
    const { message: edited } = await updated(grace, message.id);
    expect(edited.plainText).toBe("Read http://www.example.com/ today");
    // The page the link goes to is the one whose preview was taken out, though it's written otherwise. A
    // message sent after it, which the room previews, is previewed after it would have been.
    const other = await post(ada, "<p>http://www.example.org/</p>");
    await updated(grace, other.id);
    await settle(ada, grace);
    expect(previewedIn(grace, message.id)).toEqual([]);

    // Nor does opening the room again.
    const linus = await connect(room, "Linus");
    expect(previewOf(linus.welcome.messages.find(({ id }) => id === message.id)!)).toBe(false);
  });

  it("keeps a preview taken out with an edit out, rather than previewing the message again", async () => {
    internet();
    const room = await freshRoom("edited-out");
    const ada = await connect(room, "Ada");
    const message = await post(ada, PREVIEWED);
    ada.send({ type: "message.update", messageId: message.id, body: "<p>Read http://www.example.com/</p>" });
    expect(previewOf((await updated(ada, message.id)).message)).toBe(false);
    await settle(ada);
    // A message sent after it, which the room previews, after it would have previewed this one.
    const other = await post(ada, "<p>http://www.example.org/</p>");
    await updated(ada, other.id);
    await settle(ada);
    expect(previewedIn(ada, message.id)).toEqual([]);
  });

  it("lets an administrator take a preview out of anyone's message, and nobody else", async () => {
    await freshDeploy();
    internet();
    const room = await freshRoom("x-administrator");
    const [ada, grace, linus] = [await connect(room, await administrator()), await connect(room, "Grace"), await connect(room, "Linus")];
    const message = await post(grace, PREVIEWED);

    linus.send({ type: "message.unpreview", messageId: message.id, url: "https://example.com/" });
    expect((await linus.next("error")).message).toBe("You can only edit your own messages");
    await settle(linus, grace);
    expect(grace.pending("message.updated")).toEqual([]);

    ada.send({ type: "message.unpreview", messageId: message.id, url: "https://example.com/" });
    const { message: unpreviewed } = await updated(grace, message.id);
    expect(previewOf(unpreviewed)).toBe(false);
    expect(unpreviewed.creator).toEqual(grace.me);
  });

  it("previews a link added by an edit after a preview taken out under the page's own address, rather than giving up", async () => {
    internet();
    const room = await freshRoom("x-canonical");
    const ada = await connect(room, "Ada");
    // http://www.example.com/ says its own address is https://example.com/, which the preview keeps.
    const message = await post(ada, PREVIEWED);
    ada.send({ type: "message.unpreview", messageId: message.id, url: "https://example.com/" });
    expect(previewOf((await updated(ada, message.id)).message)).toBe(false);

    ada.send({ type: "message.update", messageId: message.id, body: "<p>Read http://www.example.com/ and http://www.example.org/</p>" });
    await updated(ada, message.id);
    const { message: previewed } = await updated(ada, message.id);
    expect(previewed.body).toContain("Another example");
    expect(previewed.body).not.toContain("An example page.");
    // The link as written is kept out from then on, so it isn't unfurled again.
    const [row] = (await roomSql(room, "SELECT unpreviewed FROM messages WHERE id = ?", message.id)) as Array<{ unpreviewed: string }>;
    expect(JSON.parse(row!.unpreviewed)).toEqual(["https://example.com/", "http://www.example.com/"]);
  });

  it("forgets the oldest link kept out once a message has the most, rather than the newest", async () => {
    internet();
    const room = await freshRoom("x-cap");
    const ada = await connect(room, "Ada");
    const message = await post(ada, PREVIEWED);
    const full = Array.from({ length: MAX_KEPT_UNPREVIEWED }, (_, i) => `https://example.net/${i}`);
    await roomSql(room, "UPDATE messages SET unpreviewed = ? WHERE id = ?", JSON.stringify(full), message.id);

    // An edit that takes the preview out.
    ada.send({ type: "message.update", messageId: message.id, body: "<p>Read it</p>" });
    expect(previewOf((await updated(ada, message.id)).message)).toBe(false);
    const [row] = (await roomSql(room, "SELECT unpreviewed FROM messages WHERE id = ?", message.id)) as Array<{ unpreviewed: string }>;
    expect(JSON.parse(row!.unpreviewed)).toEqual([...full.slice(1), "https://example.com/"]);
  });

  it("has search show the message without a preview taken out", async () => {
    internet();
    const room = await freshRoom("x-search");
    const ada = await connect(room, "Ada");
    const message = await post(ada, PREVIEWED);
    const kept = async () => ((await searchSql("SELECT message FROM search_messages WHERE message_id = ?", message.id)) as Array<{ message: string | null }>)[0]?.message ?? "";
    await vi.waitFor(async () => expect(await kept()).toContain(OPENGRAPH_EMBED_CONTENT_TYPE), { timeout: 5_000 });

    ada.send({ type: "message.unpreview", messageId: message.id, url: "https://example.com/" });
    await updated(ada, message.id);
    await vi.waitFor(async () => expect(await kept()).not.toContain(OPENGRAPH_EMBED_CONTENT_TYPE), { timeout: 5_000 });
  });

  it("keeps a preview still on its way out of a message whose preview is taken out first", async () => {
    const room = await freshRoom("x-before-preview");
    const ada = await connect(room, "Ada");
    // The page can't be reached as it's sent, so the room has no preview of it yet.
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
    const message = await post(ada, "<p>http://www.example.com/</p>");
    await settle(ada);
    ada.send({ type: "message.unpreview", messageId: message.id, url: "http://www.example.com/" });
    await settle(ada);
    expect(ada.pending("error")).toEqual([]);
    vi.restoreAllMocks();

    internet();
    ada.send({ type: "message.update", messageId: message.id, body: "<p>http://www.example.com/ again</p>" });
    expect(previewOf((await updated(ada, message.id)).message)).toBe(false);
    const other = await post(ada, "<p>http://www.example.org/</p>");
    await updated(ada, other.id);
    await settle(ada);
    expect(previewedIn(ada, message.id)).toEqual([]);
  });
});

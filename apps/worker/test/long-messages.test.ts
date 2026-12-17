import type { Bootstrap, NewWorkspace } from "@ember/protocol";
import { evictDurableObject } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { api, cookieOf, freshDeploy, openWorkspaceSocket, shown, signIn, workspaceSql, workspaceStub, type Session } from "./support";

// Collapse long messages, in General settings: off until an administrator turns it on, then a long
// message's text folds behind Show more past Lines shown, 16 until they pick another from 6 to 60. Both
// are kept in the account's settings JSON and reach every tab with the account.

beforeEach(freshDeploy);

const as = (session: Session) => ({ Cookie: session.cookie });

/** Sets Ember up with Ada as its administrator, signed in. */
async function setUp(): Promise<Session> {
  const response = await api("/api/first_run", { method: "POST", body: JSON.stringify({ name: "Ada Lovelace", emailAddress: "ada@example.com", password: "analytical engine" }) });
  expect(response.status).toBe(201);
  return { user: shown(((await response.json()) as NewWorkspace).user), cookie: cookieOf(response) };
}

/** What changing the workspace as `session` answers, as General's Save changes sends it. */
const change = (session: Session, changes: unknown) => api("/api/account", { method: "PATCH", headers: as(session), body: JSON.stringify(changes) });

/** The account as a page nobody has signed in on is shown it. */
const shownAccount = async () => ((await (await api("/api/bootstrap")).json()) as Bootstrap).account;

/** The account's settings as the Workspace keeps them. */
async function storedSettings(): Promise<Record<string, unknown>> {
  const [{ settings }] = (await workspaceSql("SELECT settings FROM accounts")) as [{ settings: string | null }];
  return settings === null ? {} : (JSON.parse(settings) as Record<string, unknown>);
}

describe("Collapse long messages (setting)", () => {
  it("is off, folding after 16 lines, until an administrator says otherwise, before first run too", async () => {
    expect(await shownAccount()).toMatchObject({ collapseLongMessages: false, collapseLongMessagesLines: 16 });
    await setUp();
    expect(await shownAccount()).toMatchObject({ collapseLongMessages: false, collapseLongMessagesLines: 16 });
    expect(await storedSettings()).not.toHaveProperty("collapse_long_messages");
    expect(await storedSettings()).not.toHaveProperty("collapse_long_messages_lines");
  });

  it("changes for every tab as an administrator turns it on and picks the lines, keeping the other settings, and after the Workspace starts afresh", async () => {
    const ada = await setUp();
    const grace = await signIn("Grace");
    const sockets = [await openWorkspaceSocket(ada), await openWorkspaceSocket(grace)];

    const response = await change(ada, { collapseLongMessagesLines: 24, settings: { collapseLongMessages: true, warnBeforeNotifying: false } });
    expect(response.status, await response.clone().text()).toBe(200);
    expect(await response.json()).toMatchObject({ account: { collapseLongMessages: true, collapseLongMessagesLines: 24, warnBeforeNotifying: false } });
    for (const socket of sockets) {
      expect(await socket.next()).toMatchObject({ type: "account.updated", account: { collapseLongMessages: true, collapseLongMessagesLines: 24 } });
    }
    expect(await storedSettings()).toMatchObject({ collapse_long_messages: true, collapse_long_messages_lines: 24, warn_before_notifying: false });
    await evictDurableObject(workspaceStub());
    expect(await shownAccount()).toMatchObject({ collapseLongMessages: true, collapseLongMessagesLines: 24 });

    // The same again is nothing new, and turning it off keeps the lines for when it's on again.
    const again = [await openWorkspaceSocket(ada), await openWorkspaceSocket(grace)];
    expect((await change(ada, { collapseLongMessagesLines: 24, settings: { collapseLongMessages: true } })).status).toBe(200);
    for (const socket of again) expect(await socket.answers()).toBe(true);
    expect(await (await change(ada, { settings: { collapseLongMessages: false } })).json()).toMatchObject({ account: { collapseLongMessages: false, collapseLongMessagesLines: 24 } });
    for (const socket of again) expect(await socket.next()).toMatchObject({ type: "account.updated", account: { collapseLongMessages: false, collapseLongMessagesLines: 24 } });
  });

  it("is administrators' to change, the switch only on or off, and the lines a whole number from 6 to 60", async () => {
    const ada = await setUp();
    const grace = await signIn("Grace");
    const refused = await change(grace, { settings: { collapseLongMessages: true } });
    expect([refused.status, await refused.json()]).toEqual([403, { error: "Only administrators can change the workspace" }]);
    const unclear = await change(ada, { settings: { collapseLongMessages: "yes" } });
    expect([unclear.status, await unclear.json()]).toEqual([422, { error: "Collapse long messages must be true or false" }]);
    for (const lines of [5, 61, 12.5, "16", null]) {
      const response = await change(ada, { collapseLongMessagesLines: lines });
      expect([response.status, await response.json()]).toEqual([422, { error: "Lines shown must be a whole number from 6 to 60" }]);
    }
    for (const lines of [6, 60]) expect(await (await change(ada, { collapseLongMessagesLines: lines })).json()).toMatchObject({ account: { collapseLongMessagesLines: lines } });
    expect(await storedSettings()).toMatchObject({ collapse_long_messages_lines: 60 });
  });

  it.each([
    ["a number of lines out of bounds", '{"collapse_long_messages": true, "collapse_long_messages_lines": 2}', true],
    ["lines that aren't a number", '{"collapse_long_messages": "on", "collapse_long_messages_lines": "many"}', true],
    ["a blank switch", '{"collapse_long_messages": ""}', false],
  ])("reads %s as 16 lines, and the switch on only while it's present", async (_, stored, on) => {
    await setUp();
    await workspaceSql("UPDATE accounts SET settings = ?", stored);
    // Started afresh, the Workspace has to read the account again.
    await evictDurableObject(workspaceStub());
    expect(await shownAccount()).toMatchObject({ collapseLongMessages: on, collapseLongMessagesLines: 16 });
  });
});

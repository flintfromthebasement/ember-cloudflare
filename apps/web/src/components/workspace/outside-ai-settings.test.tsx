import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_PREVIEW_SITES, OUTSIDE_FORBIDDEN } from "@ember/protocol/outside";
import { ApiError } from "@/lib/api";
import { CONFIRM_STOP_OUTSIDE_AI, OUTSIDE_AI_SETTING_EXPLAINED, outsideAiAddress, OutsideAiSettings, PREVIEW_SITES_EXPLAINED } from "./outside-ai-settings";

/** Answers changing whether AI apps may connect as Ember would, or as `changed` says, keeping what was sent. */
function serve(changed?: () => Response | Promise<Response>) {
  const sent: Array<[string, unknown]> = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = `${init?.method ?? "GET"} ${String(input)}`;
    if (request !== "PUT /api/account/outside_ai") throw new Error(`Unexpected request for ${request}`);
    const body = JSON.parse(String(init?.body)) as { on: boolean };
    sent.push([request, body]);
    return changed ? changed() : Response.json(body);
  });
  return sent;
}

type Save = (sites: string[], settled: (saved: boolean) => void) => void;

/** The card as the AI assistant tab shows it, taking what its switch changes and the sites `save` saves, with outside AI `on` and `sites` listed to begin with. */
function Card({ on: began, sites: listed, save, onFailed }: { on: boolean; sites: string[]; save: Save; onFailed: (error: unknown) => void }) {
  const [on, setOn] = useState(began);
  const [sites, setSites] = useState(listed);
  const saveSites: Save = (changed, settled) =>
    save(changed, (saved) => {
      if (saved) setSites(changed);
      settled(saved);
    });
  return <OutsideAiSettings on={on} onChanged={setOn} previewSites={sites} savePreviewSites={saveSites} onFailed={onFailed} />;
}

function showCard(on: boolean, { sites = [], save = (_, settled) => settled(true) }: { sites?: string[]; save?: Save } = {}) {
  const onFailed = vi.fn();
  const saving = vi.fn(save);
  render(<Card on={on} sites={sites} save={saving} onFailed={onFailed} />);
  return { user: userEvent.setup(), onFailed, saving };
}

const card = () => screen.getByRole("region", { name: "Outside AI" });
const theSwitch = () => within(card()).getByRole("switch", { name: "Let AI apps connect to Ember" });
const ADDRESS = outsideAiAddress(`${location.origin}/mcp`);

afterEach(() => vi.restoreAllMocks());

describe("The Outside AI card", () => {
  it("says what letting AI apps connect does, with its switch off while they can't", () => {
    showCard(false);

    expect(within(card()).getByRole("heading", { level: 2, name: "Outside AI" })).toBeVisible();
    expect(theSwitch()).toBeEnabled();
    expect(theSwitch()).not.toBeChecked();
    expect(within(card()).getByText(OUTSIDE_AI_SETTING_EXPLAINED)).toBeVisible();
    expect(theSwitch()).toHaveAccessibleDescription(OUTSIDE_AI_SETTING_EXPLAINED);
    expect(screen.queryByText(ADDRESS)).toBeNull();
  });

  it("turns on without asking, and then gives the address people give an AI app", async () => {
    const sent = serve();
    const confirmed = vi.spyOn(window, "confirm");
    const { user, onFailed } = showCard(false);

    await user.click(theSwitch());

    expect(await screen.findByText(ADDRESS)).toBeVisible();
    expect(ADDRESS).toBe(`People give an AI app this address, which their profile shows them: ${location.origin}/mcp`);
    expect(theSwitch()).toBeChecked();
    expect(theSwitch()).toBeEnabled();
    expect(sent).toEqual([["PUT /api/account/outside_ai", { on: true }]]);
    expect(confirmed).not.toHaveBeenCalled();
    expect(onFailed).not.toHaveBeenCalled();
  });

  it("asks before turning off, as that disconnects every app, and leaves it on when the answer is no", async () => {
    const sent = serve();
    const confirmed = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    const { user } = showCard(true);
    expect(screen.getByText(ADDRESS)).toBeVisible();
    expect(theSwitch()).toBeChecked();

    await user.click(theSwitch());
    expect(confirmed).toHaveBeenLastCalledWith(CONFIRM_STOP_OUTSIDE_AI);
    expect(theSwitch()).toBeChecked();
    expect(sent).toEqual([]);

    await user.click(theSwitch());
    await waitFor(() => expect(screen.queryByText(ADDRESS)).toBeNull());
    expect(theSwitch()).not.toBeChecked();
    expect(sent).toEqual([["PUT /api/account/outside_ai", { on: false }]]);
  });

  it("says why a change failed, and shows the switch as it was", async () => {
    serve(() => Response.json({ error: OUTSIDE_FORBIDDEN }, { status: 403 }));
    const { user, onFailed } = showCard(false);

    await user.click(theSwitch());

    await waitFor(() => expect(onFailed).toHaveBeenCalledOnce());
    const [error] = onFailed.mock.calls[0] as [ApiError];
    expect(error).toBeInstanceOf(ApiError);
    expect(error.message).toBe(OUTSIDE_FORBIDDEN);
    expect(theSwitch()).not.toBeChecked();
    expect(theSwitch()).toBeEnabled();
  });
});

describe("The sites the Outside AI card previews links to", () => {
  const previews = () => screen.getByRole("group", { name: "Link previews" });
  const field = () => within(previews()).getByRole("textbox", { name: "Add a site" });
  const listed = () => within(previews()).queryAllByRole("listitem").map((site) => site.textContent);
  const saveButton = () => within(previews()).queryByRole("button", { name: "Save sites" });

  it("are shown only while AI apps may connect, with why to list only ones that are trusted", async () => {
    serve();
    const { user } = showCard(false, { sites: ["example.com"] });
    expect(screen.queryByRole("group", { name: "Link previews" })).toBeNull();

    await user.click(theSwitch());

    await waitFor(() => expect(previews()).toHaveAccessibleDescription(PREVIEW_SITES_EXPLAINED));
    expect(listed()).toEqual(["example.com"]);
    expect(saveButton()).toBeNull();
  });

  it("are listed by their domains, from what's typed or a page's address pasted, and saved together", async () => {
    const { user, saving } = showCard(true);
    expect(within(previews()).getByText("No sites yet, so every link an AI app sends shows without a preview.")).toBeVisible();

    await user.type(field(), "Example.com, https://www.example.org/news?page=2{Enter}");
    expect(field()).toHaveValue("");
    expect(listed()).toEqual(["example.com", "example.org"]);
    expect(saving).not.toHaveBeenCalled();

    await user.click(saveButton()!);
    expect(saving).toHaveBeenCalledExactlyOnceWith(["example.com", "example.org"], expect.any(Function));
    expect(listed()).toEqual(["example.com", "example.org"]);
    expect(saveButton()).toBeNull();
  });

  it("are only the ones named, not what comes after a comma or semicolon in a page's address", async () => {
    const { user } = showCard(true);

    await user.type(field(), "https://example.com/?related=one.example,two.example;three.example{Enter}");
    expect(listed()).toEqual(["example.com"]);

    await user.type(field(), "https://a.example, https://b.example/news; c.example,d.example;e.example{Enter}");
    expect(listed()).toEqual(["example.com", "a.example", "b.example", "c.example", "d.example", "e.example"]);
    expect(within(previews()).queryByRole("alert")).toBeNull();
  });

  it("say to list where Ember reads X's posts too, once X is listed without it", async () => {
    const { user } = showCard(true);
    const why = "To preview posts on X, list fxtwitter.com too, which is where Ember reads them.";
    expect(within(previews()).queryByText(why)).toBeNull();

    await user.type(field(), "x.com{Enter}");
    expect(within(previews()).getByText(why)).toBeVisible();

    await user.type(field(), "fxtwitter.com{Enter}");
    expect(within(previews()).queryByText(why)).toBeNull();
  });

  it("are taken off the list by pressing them, the last one too, with nothing to save once they're as kept", async () => {
    const { user, saving } = showCard(true, { sites: ["example.com"] });

    await user.click(within(previews()).getByRole("button", { name: "Remove example.com" }));
    expect(listed()).toEqual([]);
    await user.type(field(), "example.com{Enter}");
    expect(saveButton()).toBeNull();

    await user.click(within(previews()).getByRole("button", { name: "Remove example.com" }));
    await user.click(saveButton()!);
    expect(saving).toHaveBeenCalledExactlyOnceWith([], expect.any(Function));
    expect(listed()).toEqual([]);
  });

  it("are never what isn't a domain, which stays in the field with why, nor more than Ember keeps", async () => {
    const { user } = showCard(true, { sites: Array.from({ length: MAX_PREVIEW_SITES - 1 }, (_, n) => `site${n}.example`) });

    await user.type(field(), "nowhere last.example{Enter}");
    expect(within(previews()).getByRole("alert")).toHaveTextContent("nowhere isn't a domain, such as example.com.");
    expect(field()).toHaveValue("nowhere");
    expect(field()).toBeInvalid();
    expect(listed()).toHaveLength(MAX_PREVIEW_SITES);

    await user.clear(field());
    await user.type(field(), "one-more.example{Enter}");
    expect(within(previews()).getByRole("alert")).toHaveTextContent(`Ember previews links to at most ${MAX_PREVIEW_SITES} sites.`);
    expect(listed()).toHaveLength(MAX_PREVIEW_SITES);
  });

  it("stay as changed when saving them fails, to try again, and can't change while it goes on", async () => {
    let settle: (saved: boolean) => void = () => undefined;
    const { user } = showCard(true, { save: (_, settled) => (settle = settled) });
    await user.type(field(), "example.com{Enter}");
    await user.click(saveButton()!);
    expect(saveButton()).toBeDisabled();
    expect(within(previews()).getByRole("button", { name: "Remove example.com" })).toBeDisabled();

    act(() => settle(false));
    expect(saveButton()).toBeEnabled();
    expect(listed()).toEqual(["example.com"]);
  });
});

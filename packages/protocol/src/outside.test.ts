import { describe, expect, it } from "vitest";
import { grantedOutsideScopes, MAX_PREVIEW_SITES, optionalOutsideScopes, outsideAskOf, outsideScopesOf, parsePreviewSites, PREVIEW_SITES_REFUSED, previewSiteOf } from "./outside";

/** An address's query holding `fields`, as a page reads its own. */
const queryOf = (fields: Record<string, string>) => ({ get: (name: string) => fields[name] ?? null });

describe("An AI app's request to connect", () => {
  it("is read from the address by OAuth's names, with null for what it leaves out", () => {
    const query = queryOf({ response_type: "code", client_id: "0mgk3x2a9b4c70", redirect_uri: "https://claude.example/back", code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM", code_challenge_method: "S256" });
    expect(outsideAskOf(query)).toEqual({
      responseType: "code",
      clientId: "0mgk3x2a9b4c70",
      redirectUri: "https://claude.example/back",
      state: null,
      codeChallenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
      codeChallengeMethod: "S256",
      scope: null,
      resource: null,
    });
  });

  it("is given the scopes it names that Ember has, or the default when it names none of them that give tools", () => {
    expect(outsideScopesOf("read")).toEqual(["read"]);
    expect(outsideScopesOf("write read offline_access")).toEqual(["read", "write"]);
    expect(outsideScopesOf("private write read")).toEqual(["read", "write", "private"]);
    expect(outsideScopesOf("write")).toEqual(["write"]);
    expect(outsideScopesOf("write private")).toEqual(["write", "private"]);
    // Direct messages and private rooms are where else it reads or sends, so asking for them alone asks to read there.
    expect(outsideScopesOf("private")).toEqual(["read", "private"]);
    expect(outsideScopesOf("offline_access")).toEqual(["read"]);
    expect(outsideScopesOf("")).toEqual(["read"]);
    expect(outsideScopesOf(null)).toEqual(["read"]);
  });

  it("lets its person leave out sending, when it asks to read too", () => {
    expect(optionalOutsideScopes(["read", "write"])).toEqual(["write"]);
    expect(optionalOutsideScopes(["read"])).toEqual([]);
    expect(optionalOutsideScopes(["write"])).toEqual([]);

    expect(grantedOutsideScopes(["read", "write"], [], [])).toEqual(["read", "write"]);
    expect(grantedOutsideScopes(["read", "write"], ["write"], [])).toEqual(["read"]);
    // Reading can't be left out, nor the only thing it asks for, nor anything that isn't a scope.
    expect(grantedOutsideScopes(["read", "write"], ["read", "write", "admin", 7], [])).toEqual(["read"]);
    expect(grantedOutsideScopes(["write"], ["write"], [])).toEqual(["write"]);
    expect(grantedOutsideScopes(["read"], ["read"], [])).toEqual(["read"]);
  });

  it("gives its person's direct messages and private rooms only when they tick them, whatever else it asks", () => {
    expect(optionalOutsideScopes(["read", "write", "private"])).toEqual(["write", "private"]);
    expect(optionalOutsideScopes(["read", "private"])).toEqual(["private"]);
    expect(optionalOutsideScopes(["write", "private"])).toEqual(["private"]);

    expect(grantedOutsideScopes(["read", "write", "private"], [], [])).toEqual(["read", "write"]);
    expect(grantedOutsideScopes(["read", "write", "private"], [], ["private"])).toEqual(["read", "write", "private"]);
    expect(grantedOutsideScopes(["read", "write", "private"], ["write"], ["private"])).toEqual(["read", "private"]);
    // Leaving them out of what's left out doesn't tick them, nor does ticking what it didn't ask for.
    expect(grantedOutsideScopes(["read", "private"], ["write"], [])).toEqual(["read"]);
    expect(grantedOutsideScopes(["read", "write"], [], ["private"])).toEqual(["read", "write"]);
    expect(grantedOutsideScopes(["write", "private"], [], ["private", "write"])).toEqual(["write", "private"]);
    expect(grantedOutsideScopes(["write", "private"], ["write"], [])).toEqual(["write"]);
  });
});

describe("The sites whose links Ember previews in what AI apps send", () => {
  it("are named by their domains, typed or in a page's address, without the www. they answer with too", () => {
    for (const typed of ["example.com", " Example.COM ", "www.example.com", "https://example.com", "http://www.example.com/news/today?page=2#top"]) expect([typed, previewSiteOf(typed)]).toEqual([typed, "example.com"]);
    expect(previewSiteOf("b\u00fccher.example")).toBe("xn--bcher-kva.example");
    // Another subdomain is another site, which on a host such as github.io is another person's.
    expect(previewSiteOf("https://ember.github.io/docs")).toBe("ember.github.io");
    expect(previewSiteOf("www.com")).toBe("www.com");
  });

  it("name themselves, as they're kept, however many times www. comes first", () => {
    for (const [typed, site] of [["www.www.example.com", "example.com"], ["www.www.com", "www.com"], ["www.example.com", "example.com"], ["www.com", "www.com"]] as const) {
      expect([typed, previewSiteOf(typed)]).toEqual([typed, site]);
      expect([site, previewSiteOf(site)]).toEqual([site, site]);
    }
  });

  it("are never an address, a port, a name in this network, or an address with a user in it", () => {
    for (const typed of ["", "example", "localhost", "127.0.0.1", "http://[::1]/", "example.com:8080", "https://example.com@elsewhere.example/", "ftp://example.com", "exa mple.com"]) expect([typed, previewSiteOf(typed)]).toEqual([typed, null]);
  });

  it("are listed once each, up to a limit, or not at all when one isn't a site", () => {
    expect(parsePreviewSites({ sites: ["example.com", "https://www.example.com/", "example.org"] })).toEqual({ sites: ["example.com", "example.org"] });
    expect(parsePreviewSites({ sites: [] })).toEqual({ sites: [] });
    const many = Array.from({ length: MAX_PREVIEW_SITES }, (_, n) => `site${n}.example`);
    expect(parsePreviewSites({ sites: many })).toEqual({ sites: many });
    for (const data of [null, [], "example.com", {}, { sites: "example.com" }, { sites: ["example.com", "nowhere"] }, { sites: ["example.com", 7] }, { sites: [...many, "one-more.example"] }]) expect(parsePreviewSites(data)).toBe(PREVIEW_SITES_REFUSED);
  });
});

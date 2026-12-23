import { describe, expect, it } from "vitest";
import { buildQuery, parseSearchParams } from "../src/lib/marketplace/search-params";
import { formatDuration, mediaUrl, megapixels } from "../src/lib/marketplace/media";

describe("parseSearchParams", () => {
  it("applies defaults", () => {
    expect(parseSearchParams({})).toEqual({ sort: "relevance", page: 1 });
  });
  it("ignores empty form values", () => {
    expect(parseSearchParams({ q: "", type: "", minWidth: "" })).toEqual({ sort: "relevance", page: 1 });
  });
  it("drops only invalid keys", () => {
    const p = parseSearchParams({ q: "sea", type: "bogus", page: "0" });
    expect(p.q).toBe("sea");
    expect(p.type).toBeUndefined();
    expect(p.page).toBe(1);
  });
  it("takes the first of repeated params and trims", () => {
    expect(parseSearchParams({ q: ["  cat ", "dog"] }).q).toBe("cat");
  });
});

describe("buildQuery", () => {
  it("omits defaults and sets overrides", () => {
    expect(buildQuery({ q: "sea", sort: "relevance", page: 1 }, { page: 2 })).toBe("?q=sea&page=2");
  });
});

describe("media helpers", () => {
  it("builds only branded preview routes, never arbitrary CDN keys", () => {
    expect(mediaUrl("a/b.jpg")).toBeNull();
    const id = "cd5fe7af-4581-460c-a289-1a757f25e810";
    expect(mediaUrl(`previews/${id}/brand-v1/thumb.webp`)).toBe(`/api/preview/${id}/thumbnail`);
    expect(mediaUrl(`previews/${id}/thumb.webp`)).toBeNull();
  });
  it("formats duration and megapixels", () => {
    expect(formatDuration(75)).toBe("1:15");
    expect(megapixels(4000, 3000)).toBe("12.0");
  });
});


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
  it("builds CDN urls only when configured", () => {
    delete process.env.NEXT_PUBLIC_MEDIA_CDN_URL;
    expect(mediaUrl("a/b.jpg")).toBeNull();
    process.env.NEXT_PUBLIC_MEDIA_CDN_URL = "https://cdn.example.com/";
    expect(mediaUrl("/a/b.jpg")).toBe("https://cdn.example.com/a/b.jpg");
  });
  it("formats duration and megapixels", () => {
    expect(formatDuration(75)).toBe("1:15");
    expect(megapixels(4000, 3000)).toBe("12.0");
  });
});

import { describe, expect, it } from "vitest";
import { checkSvgSafety, verifySignature } from "../src/lib/uploads/signatures";
import { normalizeKeywords, orientationFor, parseMetadataForm } from "../src/lib/uploads/metadata";
import { partCount, specFor } from "../src/lib/uploads/config";

const bytes = (...n: number[]) => new Uint8Array(n);
const text = (s: string) => new TextEncoder().encode(s);

describe("verifySignature", () => {
  it("accepts real signatures", () => {
    expect(verifySignature("jpg", bytes(0xff, 0xd8, 0xff, 0xe0)).ok).toBe(true);
    expect(verifySignature("png", bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)).ok).toBe(true);
    expect(verifySignature("mp4", new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d])).ok).toBe(true);
    expect(verifySignature("svg", text('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"/>')).ok).toBe(true);
  });
  it("rejects mismatched content", () => {
    expect(verifySignature("png", bytes(0xff, 0xd8, 0xff)).ok).toBe(false);
    expect(verifySignature("jpg", text("MZ executable")).ok).toBe(false);
    expect(verifySignature("svg", text("<html><body/></html>")).ok).toBe(false);
    expect(verifySignature("exe", bytes(1, 2, 3)).ok).toBe(false);
  });
});

describe("checkSvgSafety", () => {
  it("allows a plain svg", () => expect(checkSvgSafety('<svg xmlns="http://www.w3.org/2000/svg"><rect fill="url(#g)"/></svg>')).toBeNull());
  it("blocks active or external content", () => {
    for (const s of ["<svg><script>1</script></svg>", '<svg onload="x()"/>', '<svg><image href="http://evil/x.png"/></svg>',
      '<svg><foreignObject/></svg>', "<!DOCTYPE svg [<!ENTITY a 'b'>]><svg/>", '<svg><rect style="fill:url(https://x/y)"/></svg>'])
      expect(checkSvgSafety(s)).not.toBeNull();
  });
});

describe("metadata helpers", () => {
  it("normalises keywords", () => {
    expect(normalizeKeywords("Sea, sea ,  Blue  Sky;; a, <b>tag</b>")).toEqual(["sea", "blue sky", "tag"]);
  });
  it("derives orientation", () => {
    expect(orientationFor(4000, 3000)).toBe("horizontal");
    expect(orientationFor(3000, 4000)).toBe("vertical");
    expect(orientationFor(1000, 1020)).toBe("square");
  });
  it("validates the metadata form", () => {
    const fd = new FormData();
    fd.set("title", "Ab"); fd.set("category", "education");
    expect(parseMetadataForm(fd).success).toBe(false);
    fd.set("title", "Students in class"); fd.set("keywords", "school, class, students");
    const r = parseMetadataForm(fd);
    expect(r.success && r.data.keywords).toEqual(["school", "class", "students"]);
  });
});

describe("upload config", () => {
  it("maps extensions and rejects others", () => {
    expect(specFor("Photo.JPG")?.media).toBe("image");
    expect(specFor("clip.mov")?.media).toBe("video");
    expect(specFor("design.eps")).toBeNull();
  });
  it("computes part counts", () => {
    expect(partCount(1)).toBe(1);
    expect(partCount(16 * 1024 * 1024 + 1)).toBe(2);
  });
});

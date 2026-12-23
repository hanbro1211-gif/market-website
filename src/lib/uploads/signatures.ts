/** File-signature (magic byte) verification. Extension and client MIME type are never trusted. */
export type SigResult = { ok: true } | { ok: false; reason: string };

const startsWith = (b: Uint8Array, sig: number[], offset = 0) => sig.every((v, i) => b[offset + i] === v);
const ascii = (b: Uint8Array, start: number, len: number) => String.fromCharCode(...Array.from(b.slice(start, start + len)));

export function verifySignature(ext: string, head: Uint8Array): SigResult {
  const bad = (reason: string): SigResult => ({ ok: false, reason });
  switch (ext.toLowerCase()) {
    case "jpg": case "jpeg":
      return startsWith(head, [0xff, 0xd8, 0xff]) ? { ok: true } : bad("File is not a valid JPEG.");
    case "png":
      return startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) ? { ok: true } : bad("File is not a valid PNG.");
    case "webp":
      return ascii(head, 0, 4) === "RIFF" && ascii(head, 8, 4) === "WEBP" ? { ok: true } : bad("File is not a valid WebP image.");
    case "tif": case "tiff":
      return startsWith(head, [0x49, 0x49, 0x2a, 0x00]) || startsWith(head, [0x4d, 0x4d, 0x00, 0x2a]) ? { ok: true } : bad("File is not a valid TIFF.");
    case "mp4": case "mov":
      return ascii(head, 4, 4) === "ftyp" ? { ok: true } : bad("File is not a valid MP4/MOV container.");
    case "svg": {
      const text = new TextDecoder("utf-8", { fatal: false }).decode(head).replace(/^\uFEFF/, "").trimStart();
      const looksXml = text.startsWith("<svg") || text.startsWith("<?xml") || text.startsWith("<!--") || /^<!DOCTYPE\s+svg/i.test(text);
      return looksXml && /<svg[\s>]/i.test(text) ? { ok: true } : bad("File is not a valid SVG.");
    }
    default:
      return bad("Unsupported file type.");
  }
}

/** SVG is active content. Reject anything that can run script or fetch external resources. */
export function checkSvgSafety(svg: string): string | null {
  const rules: [RegExp, string][] = [
    [/<\s*script/i, "SVG contains script."],
    [/<\s*foreignObject/i, "SVG contains foreignObject."],
    [/<\s*(iframe|embed|object)\b/i, "SVG embeds external content."],
    [/\son[a-z]+\s*=/i, "SVG contains event handlers."],
    [/<!ENTITY/i, "SVG declares XML entities."],
    [/(?:xlink:)?href\s*=\s*["']\s*(?!#|data:image\/(?:png|jpeg|webp);base64,)/i, "SVG references external resources."],
    [/url\(\s*["']?\s*(?!#|data:)/i, "SVG references external resources."],
    [/@import/i, "SVG imports external stylesheets."],
  ];
  for (const [re, msg] of rules) if (re.test(svg)) return msg;
  return null;
}

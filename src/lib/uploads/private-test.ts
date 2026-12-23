export const TEST_ORIGINALS_BUCKET = "mediaflicker-originals";
export const TEST_PREVIEWS_BUCKET = "mediaflicker-previews";
export const TEST_MAX_BYTES = 50_000_000;
export const TEST_SVG_MAX_BYTES = 10_000_000;

export function privateTestSizeLimit(ext: string) {
  return ext === "svg" ? TEST_SVG_MAX_BYTES : TEST_MAX_BYTES;
}

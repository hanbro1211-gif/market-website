// Vector lettering ensures the brand renders without a system font.
const letters: Record<string, [number, string]> = {
  M: [12, "M1 15V1L6 9 11 1V15"],
  e: [8, "M7 12H1V10Q1 6 4 6T7 10V11H1V12Q1 15 4 15T7 14"],
  d: [9, "M8 1V15M8 8Q6 6 4 6T1 10V11Q1 15 4 15T8 13"],
  i: [4, "M2 6V15M2 2V2.2"],
  a: [9, "M1 8Q3 6 5 6T8 9V15M8 11H4Q1 11 1 13T4 15Q6 15 8 13"],
  F: [10, "M1 15V1H9M1 8H7"],
  l: [4, "M2 1V15"],
  c: [8, "M7 8Q6 6 4 6T1 10V11Q1 15 4 15T7 13"],
  k: [8, "M1 1V15M7 6L1 11M3 10L7 15"],
  r: [7, "M1 15V6M1 9Q3 6 6 6"],
};

/** Repeated diagonal brand artwork, scaled to the output (not the original). */
export function watermarkSvg(width: number, height: number): Buffer {
  let x = 0;
  const paths = [..."MediaFlicker"].map((c) => {
    const [advance, d] = letters[c]!;
    const path = `<path transform="translate(${x} 0)" d="${d}"/>`;
    x += advance + 1.8;
    return path;
  }).join("");
  const scale = Math.max(0.22, Math.min(3, width / 480, height / 200));
  const tileW = (x + 38) * scale;
  const tileH = 52 * scale;
  const word = `<g transform="translate(${12 * scale} ${15 * scale}) scale(${scale})" fill="none" stroke-linecap="round" stroke-linejoin="round">`;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><title>MediaFlicker watermark</title><defs><pattern id="brand" width="${tileW}" height="${tileH}" patternUnits="userSpaceOnUse" patternTransform="rotate(-28)">${word}<g stroke="#101827" stroke-width="3.4" opacity=".35">${paths}</g><g stroke="#ffffff" stroke-width="1.8" opacity=".62">${paths}</g></g></pattern></defs><rect width="100%" height="100%" fill="url(#brand)"/></svg>`);
}

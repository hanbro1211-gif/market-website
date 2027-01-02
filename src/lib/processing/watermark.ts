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

/**
 * One faint wordmark in the exact centre. contentWidth is the visible picture width when the
 * frame is padded (portrait video), so the mark never spills onto the black bars.
 */
export function watermarkSvg(width: number, height: number, contentWidth = width): Buffer {
  let x = 0;
  const paths = [..."MediaFlicker"].map((c) => {
    const [advance, d] = letters[c]!;
    const path = `<path transform="translate(${x} 0)" d="${d}"/>`;
    x += advance + 1.8;
    return path;
  }).join("");
  const textWidth = x - 1.8;
  const scale = Math.min((contentWidth * 0.55) / textWidth, (height * 0.12) / 16);
  const left = (width - textWidth * scale) / 2;
  const top = (height - 16 * scale) / 2;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><title>MediaFlicker watermark</title><g transform="translate(${left} ${top}) scale(${scale})" fill="none" stroke-linecap="round" stroke-linejoin="round"><g stroke="#101827" stroke-width="2.6" opacity=".07">${paths}</g><g stroke="#ffffff" stroke-width="1.6" opacity=".24">${paths}</g></g></svg>`);
}

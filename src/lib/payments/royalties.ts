export type RoyaltyGroup = "image" | "video";
export const royaltyThresholds: Record<RoyaltyGroup, readonly number[]> = {
  image: [100, 250, 500, 2500, 25000, Infinity],
  video: [10, 50, 250, 5000, 25000, Infinity],
};
export const royaltyRates = [15, 20, 25, 30, 35, 40] as const;
export function royaltyLevel(group: RoyaltyGroup, ordinal: number) {
  if (!Number.isSafeInteger(ordinal) || ordinal < 1) throw new Error("Invalid licence number");
  return royaltyThresholds[group].findIndex(max => ordinal <= max) + 1;
}
export function royaltyRate(group: RoyaltyGroup, ordinal: number) {
  return royaltyRates[royaltyLevel(group, ordinal) - 1]!;
}
export function tierLabel(group: RoyaltyGroup, index: number) {
  const ends = royaltyThresholds[group];
  const fmt = (n: number) => n.toLocaleString("en-US");
  if (index === 0) return "Up to " + fmt(ends[0]!);
  if (!Number.isFinite(ends[index])) return "Over " + fmt(ends[index - 1]!);
  return fmt(ends[index - 1]! + 1) + "–" + fmt(ends[index]!);
}

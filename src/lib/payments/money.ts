/** All amounts are integer minor units in a single settlement currency (assumes a 2-decimal currency such as USD). */
export function formatMoney(minor: number | bigint, currency = "USD"): string {
  return new Intl.NumberFormat("en", { style: "currency", currency }).format(Number(minor) / 100);
}

/** Strict parse of a user-entered amount like "12", "12.5", "12.50". Returns null if invalid. */
export function toMinor(input: string): number | null {
  const s = input.trim();
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ""] = s.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

/** Mirrors the SQL split in fulfill_purchase (floor for the contributor; platform keeps the remainder). */
export function splitShare(netMinor: number, contributorBps: number) {
  const contributor = Math.floor((netMinor * contributorBps) / 10000);
  return { contributor, platform: netMinor - contributor };
}

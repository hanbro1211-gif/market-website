import { describe, it, expect } from "vitest";
import { royaltyLevel, royaltyRate, royaltyThresholds, tierLabel, type RoyaltyGroup } from "../src/lib/payments/royalties";
describe("annual licence tiers", () => {
  for (const group of ["image","video"] as RoyaltyGroup[]) {
    it(group+" handles every threshold and next eligible licence", () => {
      expect(royaltyRate(group, 1)).toBe(15);
      for (let i=0;i<5;i++) {
        const n=royaltyThresholds[group][i]!;
        expect(royaltyRate(group,n)).toBe(15+i*5);
        expect(royaltyRate(group,n+1)).toBe(20+i*5);
        expect(royaltyLevel(group,n+1)).toBe(i+2);
      }
      expect(royaltyRate(group, 1000000)).toBe(40);
      expect(()=>royaltyRate(group,0)).toThrow();
    });
  }
  it("matches requested tier display",()=>{
    expect(tierLabel("image",3)).toBe("501–2,500");
    expect(tierLabel("video",4)).toBe("5,001–25,000");
  });
});

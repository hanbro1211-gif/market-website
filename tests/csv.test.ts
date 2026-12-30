import { describe, expect, it } from "vitest";
import { csv } from "../src/lib/admin/csv";

describe("csv", () => {
  it("quotes cells and blocks formulas", () => {
    expect(csv([["=1+1", 'a"b', null, 5]])).toBe(`"'=1+1","a""b","","5"\r\n`);
  });
});

import {describe,it,expect} from "vitest";
import {privateTestSizeLimit,TEST_ORIGINALS_BUCKET,TEST_MAX_BYTES} from "../src/lib/uploads/private-test";
describe("private intake limits",()=>{
  it("stays within Supabase's free-plan per-object ceiling",()=>{
    expect(TEST_MAX_BYTES).toBe(50_000_000);
    expect(privateTestSizeLimit("mp4")).toBe(50_000_000);
    expect(privateTestSizeLimit("jpg")).toBe(50_000_000);
    expect(privateTestSizeLimit("svg")).toBe(10_000_000);
    expect(TEST_ORIGINALS_BUCKET).toBe("mediaflicker-originals");
  });
});

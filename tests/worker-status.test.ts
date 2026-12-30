import { describe, expect, it } from "vitest";
import { workerStatus } from "../src/lib/admin/worker-status";

describe("workerStatus", () => {
  const now = Date.parse("2026-12-30T12:00:00Z");
  it("reports never seen, running and stale", () => {
    expect(workerStatus(null, now)).toMatch(/No scanning worker/);
    expect(workerStatus("2026-12-30T11:58:00Z", now)).toMatch(/is running/);
    expect(workerStatus("2026-12-30T11:00:00Z", now)).toMatch(/60 minutes/);
  });
});

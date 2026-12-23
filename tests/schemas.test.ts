import { describe, expect, it } from "vitest";
import { signupSchema } from "../src/lib/auth/schemas";
import { canAccess } from "../src/lib/auth/roles-shared";

describe("signupSchema", () => {
  it("rejects short passwords", () => {
    expect(signupSchema.safeParse({ email: "a@b.co", password: "short", displayName: "Al" }).success).toBe(false);
  });
  it("normalises email", () => {
    const r = signupSchema.parse({ email: " A@B.CO ", password: "long-enough-pw", displayName: "Alex" });
    expect(r.email).toBe("a@b.co");
  });
});

describe("canAccess", () => {
  it("denies buyers on admin routes", () => expect(canAccess(["buyer"], ["admin"])).toBe(false));
  it("allows admin", () => expect(canAccess(["buyer", "admin"], ["admin"])).toBe(true));
});

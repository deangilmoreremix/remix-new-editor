import { describe, expect, test } from "bun:test";
import { brandFrom } from "./overlay/src/lib/auth/brand";

describe("brandFrom", () => {
  test("accepts the two SmartVideo sites", () => { expect(brandFrom("remix")).toBe("remix"); expect(brandFrom("ohb")).toBe("ohb"); });
  test("refuses anything else", () => {
    for (const v of ["", "REMIX", "remix; x=1", "<script>", undefined, null, 5]) expect(brandFrom(v)).toBeNull();
  });
});

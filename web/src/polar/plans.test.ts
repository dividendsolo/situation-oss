import { describe, expect, it } from "vitest";
import { PLAN_PRICE, PLANS, planOf } from "./plans";

describe("the plans on sale", () => {
  it("is monthly and yearly, and nothing bought once", () => {
    expect(PLANS).toEqual(["monthly", "yearly"]);
  });

  it("prices every plan it sells, and sells no lifetime price", () => {
    expect(Object.keys(PLAN_PRICE).sort()).toEqual([...PLANS].sort());
    for (const price of Object.values(PLAN_PRICE))
      expect(price, price).not.toMatch(/\bonce\b|\blife\b|\blifetime\b/i);
  });

  it("refuses a lifetime plan asked for by name", () => {
    expect(planOf("lifetime")).toBeNull();
    expect(planOf("monthly")).toBe("monthly");
  });
});

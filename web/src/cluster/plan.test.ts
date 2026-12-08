import { describe, expect, it } from "vitest";
import { portsFor, workersFor } from "./plan";

describe("the web processes one box runs", () => {
  it("is one per core, and never more than the cores", () => {
    expect(workersFor(4, undefined)).toBe(4);
    expect(workersFor(4, "")).toBe(4);
    expect(workersFor(4, "nonsense")).toBe(4);
    expect(workersFor(4, "8")).toBe(4);
    expect(workersFor(1, "4")).toBe(1);
  });

  it("is whatever WEB_CONCURRENCY asks for, when that is less", () => {
    expect(workersFor(4, "3")).toBe(3);
    expect(workersFor(4, "1")).toBe(1);
    expect(workersFor(4, "0")).toBe(4);
    expect(workersFor(4, "-2")).toBe(4);
    expect(workersFor(4, "2.7")).toBe(2);
  });
});

describe("the ports the web processes listen on", () => {
  it("are one above the public port, one each, never the public port", () => {
    expect(portsFor(3000, 4)).toEqual([3001, 3002, 3003, 3004]);
    expect(portsFor(3000, 1)).toEqual([3001]);
    expect(portsFor(3000, 4)).not.toContain(3000);
  });
});

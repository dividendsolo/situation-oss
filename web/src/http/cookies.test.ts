import { describe, expect, it } from "vitest";
import { cookieOf } from "./cookies";

describe("a request's cookies", () => {
  it("reads the named cookie among the others", () => {
    expect(cookieOf("session_token=abc; theme=dark", "theme")).toBe("dark");
  });

  it("reads a cookie hard against the one before it", () => {
    expect(cookieOf("theme=dark;visitor=v-1", "visitor")).toBe("v-1");
  });

  it("keeps a value whole when it holds an equals sign", () => {
    expect(cookieOf("visitor=v=1", "visitor")).toBe("v=1");
  });

  it("reads an empty value as empty, which its callers treat as absent", () => {
    expect(cookieOf("visitor=; theme=dark", "visitor")).toBe("");
  });

  it("does not match a name that is only the end of another", () => {
    expect(cookieOf("situation_visitor=v-1", "visitor_id")).toBeNull();
  });

  it("answers nothing for a header with no cookies", () => {
    expect(cookieOf(null, "visitor")).toBeNull();
    expect(cookieOf("", "visitor")).toBeNull();
  });
});

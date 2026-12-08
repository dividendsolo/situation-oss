import { describe, expect, it } from "vitest";
import { GET } from "./route";

describe("GET /up", () => {
  it("answers 200 once the app has booted, for a health check", async () => {
    const response = GET();
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("OK");
  });
});

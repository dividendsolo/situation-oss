import { describe, expect, it } from "vitest";
import {
  BAD_REQUEST_TITLE,
  BUSY_TITLE,
  STALE_FORM_TITLE,
  UNSUPPORTED_BROWSER_TITLE,
} from "@/app/error-pieces";
import { GET, POST } from "./route";

const TITLES = {
  "400": BAD_REQUEST_TITLE,
  "406": UNSUPPORTED_BROWSER_TITLE,
  "422": STALE_FORM_TITLE,
  "503": BUSY_TITLE,
};

type Handler = typeof GET;

const call = (handler: Handler, status: string, method: string) =>
  handler(new Request(`http://localhost/errors/${status}`, { method }), {
    params: Promise.resolve({ status }),
  });

describe("the error page route", () => {
  for (const [verb, handler] of Object.entries({ GET, POST })) {
    for (const [status, title] of Object.entries(TITLES)) {
      it(`answers a ${verb} for ${status} with its page`, async () => {
        const response = await call(handler, status, verb);
        expect(response.status).toBe(Number(status));
        expect(await response.text()).toContain(`<title>${title}</title>`);
      });
    }
  }

  it("404s a status it does not carry", async () => {
    const response = await call(GET, "500", "GET");
    expect(response.status).toBe(404);
  });
});

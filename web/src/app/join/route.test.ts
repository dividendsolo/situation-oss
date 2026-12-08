import { describe, expect, it } from "vitest";
import { GET } from "./route";

const before = process.env.BETTER_AUTH_URL;

const join = (url: string) => {
  const response = GET(new Request(url));
  return {
    status: response.status,
    location: response.headers.get("location"),
  };
};

describe("the /join address", () => {
  it("moves permanently to /, keeping the query", () => {
    expect(join("http://localhost:3472/join")).toEqual({
      status: 301,
      location: "http://localhost:3472/",
    });

    expect(join("http://localhost:3472/join?ref=hn")).toEqual({
      status: 301,
      location: "http://localhost:3472/?ref=hn",
    });
  });

  it("keeps the query when the site's own name answers instead of the container's", () => {
    process.env.BETTER_AUTH_URL = "https://situation.dividendsolo.com";

    try {
      expect(join("http://a1b2c3d4e5f6:3000/join?ref=hn")).toEqual({
        status: 301,
        location: "https://situation.dividendsolo.com/?ref=hn",
      });
    } finally {
      if (before === undefined) delete process.env.BETTER_AUTH_URL;
      else process.env.BETTER_AUTH_URL = before;
    }
  });
});

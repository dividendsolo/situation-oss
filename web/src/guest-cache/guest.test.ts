import { describe, expect, it, vi } from "vitest";
import { FLASH_ALERT, FLASH_EMAIL } from "@/session/flash";
import {
  copyBucket,
  GUEST_COPY_MS,
  type GuestRequest,
  guestCopy,
  servesGuestCopy,
} from "./guest";

const at = (iso: string) => new Date(iso);

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const flashing = (name: string) => ({
  has: (value: string) => value === name,
});

const request = (over: Partial<GuestRequest> = {}): GuestRequest => ({
  method: "GET",
  live: false,
  signedIn: false,
  query: {},
  readKeys: ["error", "mode"],
  cookies: { has: () => false },
  ...over,
});

describe("who is served the guest copy", () => {
  it("a signed-out GET with no query the page reads and no flash", () => {
    expect(servesGuestCopy(request())).toBe(true);
    expect(
      servesGuestCopy(request({ query: { ref: "hn", utm_source: "hn" } })),
    ).toBe(true);
    expect(servesGuestCopy(request({ query: { error: "" } }))).toBe(true);
  });

  it("never a live or signed-in visitor", () => {
    expect(servesGuestCopy(request({ live: true }))).toBe(false);
    expect(servesGuestCopy(request({ signedIn: true }))).toBe(false);
    expect(servesGuestCopy(request({ live: true, signedIn: true }))).toBe(
      false,
    );
  });

  it("never a POST", () => {
    expect(servesGuestCopy(request({ method: "POST" }))).toBe(false);
    expect(servesGuestCopy(request({ method: "HEAD" }))).toBe(false);
  });

  it("never a query the page reads", () => {
    expect(servesGuestCopy(request({ query: { error: "credentials" } }))).toBe(
      false,
    );
    expect(servesGuestCopy(request({ query: { mode: "password" } }))).toBe(
      false,
    );
    expect(
      servesGuestCopy(request({ query: { error: "link", mode: "link" } })),
    ).toBe(false);
  });

  it("never a request carrying a flash cookie", () => {
    expect(servesGuestCopy(request({ cookies: flashing(FLASH_EMAIL) }))).toBe(
      false,
    );
    expect(servesGuestCopy(request({ cookies: flashing(FLASH_ALERT) }))).toBe(
      false,
    );
  });
});

describe("the minute a copy lives for", () => {
  it("is 60 seconds, aligned so a copy is never older than that", () => {
    expect(GUEST_COPY_MS).toBe(60_000);
    expect(copyBucket(at("2026-10-22T14:05:00.000Z"))).toBe(
      copyBucket(at("2026-10-22T14:05:59.999Z")),
    );
    expect(copyBucket(at("2026-10-22T14:06:00.000Z"))).toBe(
      copyBucket(at("2026-10-22T14:05:59.999Z")) + 1,
    );
  });
});

describe("the copy a page holds", () => {
  it("is built once for the minute, then built again", async () => {
    let builds = 0;
    const build = async () => {
      builds += 1;
      return `copy ${builds}`;
    };
    const now = at("2026-10-22T14:05:10Z");
    expect(await guestCopy("landing", now, request(), build)).toBe("copy 1");
    expect(
      await guestCopy("landing", at("2026-10-22T14:05:59Z"), request(), build),
    ).toBe("copy 1");
    expect(builds).toBe(1);
    expect(
      await guestCopy("landing", at("2026-10-22T14:06:10Z"), request(), build),
    ).toBe("copy 1");
    expect(builds).toBe(2);
    await settle();
    expect(
      await guestCopy("landing", at("2026-10-22T14:06:20Z"), request(), build),
    ).toBe("copy 2");
    expect(builds).toBe(2);
  });

  it("is served while it is being built", async () => {
    let builds = 0;
    let release = () => {};
    const build = async () => {
      builds += 1;
      if (builds === 2)
        await new Promise<void>((resolve) => (release = resolve));
      return `copy ${builds}`;
    };
    const now = at("2026-10-22T19:05:10Z");
    expect(await guestCopy("wire", now, request(), build)).toBe("copy 1");
    expect(
      await guestCopy("wire", at("2026-10-22T19:06:10Z"), request(), build),
    ).toBe("copy 1");
    expect(builds).toBe(2);
    release();
    await settle();
    expect(
      await guestCopy("wire", at("2026-10-22T19:06:20Z"), request(), build),
    ).toBe("copy 2");
  });

  it("is built once for every guest who arrives while it is being built", async () => {
    let builds = 0;
    const build = async () => {
      builds += 1;
      await Promise.resolve();
      return builds;
    };
    const now = at("2026-10-22T15:05:10Z");
    const copies = await Promise.all([
      guestCopy("desk", now, request(), build),
      guestCopy("desk", now, request(), build),
      guestCopy("desk", now, request(), build),
    ]);
    expect(builds).toBe(1);
    expect(copies).toEqual([1, 1, 1]);
  });

  it("is not stored for a request that keeps its own flash cookie", async () => {
    let builds = 0;
    const build = async () => {
      builds += 1;
      return builds;
    };
    const now = at("2026-10-22T16:05:10Z");
    const flashed = request({ cookies: flashing(FLASH_EMAIL) });
    expect(await guestCopy("home", now, flashed, build)).toBe(1);
    expect(await guestCopy("home", now, flashed, build)).toBe(2);
    expect(await guestCopy("home", now, request(), build)).toBe(3);
    expect(await guestCopy("home", now, request(), build)).toBe(3);
    expect(builds).toBe(3);
  });

  it("is not kept when the build fails", async () => {
    let builds = 0;
    const build = async () => {
      builds += 1;
      if (builds === 1) throw new Error("the database is gone");
      return builds;
    };
    const now = at("2026-10-22T17:05:10Z");
    await expect(guestCopy("map", now, request(), build)).rejects.toThrow(
      "the database is gone",
    );
    expect(await guestCopy("map", now, request(), build)).toBe(2);
  });

  it("keeps the old copy when the rebuild fails, and tries again", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    let builds = 0;
    const build = async () => {
      builds += 1;
      if (builds === 2) throw new Error("the database is gone");
      return `copy ${builds}`;
    };
    const now = at("2026-10-22T20:05:10Z");
    expect(await guestCopy("guest", now, request(), build)).toBe("copy 1");
    expect(
      await guestCopy("guest", at("2026-10-22T20:06:10Z"), request(), build),
    ).toBe("copy 1");
    expect(builds).toBe(2);
    await settle();
    expect(
      await guestCopy("guest", at("2026-10-22T20:06:20Z"), request(), build),
    ).toBe("copy 1");
    expect(builds).toBe(3);
    logged.mockRestore();
  });

  it("rebuilds once for a key, however many guests arrive", async () => {
    let builds = 0;
    let release = () => {};
    const build = async () => {
      builds += 1;
      if (builds === 2)
        await new Promise<void>((resolve) => (release = resolve));
      return `copy ${builds}`;
    };
    const now = at("2026-10-22T21:05:10Z");
    expect(await guestCopy("once", now, request(), build)).toBe("copy 1");
    const later = at("2026-10-22T21:06:10Z");
    const copies = await Promise.all([
      guestCopy("once", later, request(), build),
      guestCopy("once", later, request(), build),
      guestCopy("once", later, request(), build),
    ]);
    expect(copies).toEqual(["copy 1", "copy 1", "copy 1"]);
    expect(builds).toBe(2);
    release();
    await settle();
    expect(await guestCopy("once", later, request(), build)).toBe("copy 2");
    expect(builds).toBe(2);
  });
});

describe("the age a copy lives for", () => {
  it("re-asks for the copy once the held one is over five minutes old", async () => {
    let builds = 0;
    const build = async () => {
      builds += 1;
      return `copy ${builds}`;
    };
    expect(
      await guestCopy("held", at("2026-10-22T05:17:33Z"), request(), build),
    ).toBe("copy 1");
    expect(
      await guestCopy("held", at("2026-10-22T14:17:33Z"), request(), build),
    ).toBe("copy 2");
  });

  it("waits for a fresh copy once the held one is over five minutes old", async () => {
    let builds = 0;
    const build = async () => {
      builds += 1;
      if (builds > 1) throw new Error("the database is gone");
      return `copy ${builds}`;
    };
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(
      await guestCopy("gone", at("2026-10-22T05:17:33Z"), request(), build),
    ).toBe("copy 1");
    await expect(
      guestCopy("gone", at("2026-10-22T14:17:33Z"), request(), build),
    ).rejects.toThrow("the database is gone");
    warned.mockRestore();
  });

  it("keeps serving a held copy for five minutes, then waits for the rebuild", async () => {
    let builds = 0;
    let release = () => {};
    const build = async () => {
      builds += 1;
      if (builds > 1) await new Promise<void>((resolve) => (release = resolve));
      return `copy ${builds}`;
    };
    expect(
      await guestCopy("age", at("2026-10-22T05:00:10Z"), request(), build),
    ).toBe("copy 1");
    expect(
      await guestCopy("age", at("2026-10-22T05:05:10Z"), request(), build),
    ).toBe("copy 1");
    expect(builds).toBe(2);
    const sixth = guestCopy(
      "age",
      at("2026-10-22T05:06:10Z"),
      request(),
      build,
    );
    release();
    expect(await sixth).toBe("copy 2");
  });

  it("starts a new rebuild when the one before it never finishes", async () => {
    let builds = 0;
    const build = async () => {
      builds += 1;
      if (builds === 2) await new Promise<void>(() => {});
      return `copy ${builds}`;
    };
    expect(
      await guestCopy("stuck", at("2026-10-22T05:17:33Z"), request(), build),
    ).toBe("copy 1");
    expect(
      await guestCopy("stuck", at("2026-10-22T05:18:33Z"), request(), build),
    ).toBe("copy 1");
    expect(builds).toBe(2);
    expect(
      await guestCopy("stuck", at("2026-10-22T14:17:33Z"), request(), build),
    ).toBe("copy 3");
  });

  it("ignores a stuck rebuild that lands after it was replaced", async () => {
    let builds = 0;
    let releaseStuck = () => {};
    const build = async () => {
      builds += 1;
      if (builds === 2) {
        await new Promise<void>((resolve) => (releaseStuck = resolve));
      }
      return `copy ${builds}`;
    };
    expect(
      await guestCopy("replaced", at("2026-10-22T05:00:10Z"), request(), build),
    ).toBe("copy 1");
    expect(
      await guestCopy("replaced", at("2026-10-22T05:01:10Z"), request(), build),
    ).toBe("copy 1");
    expect(builds).toBe(2);
    expect(
      await guestCopy("replaced", at("2026-10-22T05:06:11Z"), request(), build),
    ).toBe("copy 3");
    releaseStuck();
    await settle();
    expect(
      await guestCopy("replaced", at("2026-10-22T05:06:20Z"), request(), build),
    ).toBe("copy 3");
    expect(builds).toBe(3);
  });

  it("logs the failed rebuild at error level", async () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    let builds = 0;
    const build = async () => {
      builds += 1;
      if (builds === 2) throw new Error("the database is gone");
      return `copy ${builds}`;
    };
    expect(
      await guestCopy("logged", at("2026-10-22T05:00:10Z"), request(), build),
    ).toBe("copy 1");
    expect(
      await guestCopy("logged", at("2026-10-22T05:01:10Z"), request(), build),
    ).toBe("copy 1");
    await settle();
    expect(logged).toHaveBeenCalledWith(
      "the guest copy could not be rebuilt",
      expect.any(Error),
    );
    logged.mockRestore();
    warned.mockRestore();
  });
});

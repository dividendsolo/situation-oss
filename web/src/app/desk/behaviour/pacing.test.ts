import { describe, expect, it } from "vitest";
import { type Clock, createPacing } from "./pacing";

type Live = {
  due: number;
  every: number;
  repeat: boolean;
  run: () => unknown;
};

function fakeClock() {
  let now = 0;
  let next = 0;
  const live = new Map<number, Live>();

  const clock: Clock = {
    after: (ms, run) => {
      next += 1;
      const id = next;
      live.set(id, { due: now + ms, every: ms, repeat: false, run });
      return id;
    },
    repeat: (ms, run) => {
      next += 1;
      const id = next;
      live.set(id, { due: now + ms, every: ms, repeat: true, run });
      return id;
    },
    cancel: (_kind, id) => {
      live.delete(id);
    },
  };

  const advance = (ms: number) => {
    const until = now + ms;
    for (;;) {
      const due = [...live.entries()]
        .filter(([, timer]) => timer.due <= until)
        .sort((a, b) => a[1].due - b[1].due)[0];
      if (!due) break;
      const [id, timer] = due;
      now = timer.due;
      if (!timer.repeat) live.delete(id);
      timer.run();
      if (!live.has(id)) continue;
      timer.due = now + timer.every;
    }
    now = until;
  };

  return { clock, advance, live: () => live.size, now: () => now };
}

describe("the strip's timer ledger", () => {
  it("forgets a timer the moment it fires", () => {
    const fake = fakeClock();
    const timers = createPacing(fake.clock);
    let runs = 0;
    timers.later(300, () => {
      runs += 1;
    });
    expect(timers.pending()).toBe(1);
    fake.advance(299);
    expect(runs).toBe(0);
    expect(timers.pending()).toBe(1);
    fake.advance(1);
    expect(runs).toBe(1);
    expect(timers.pending()).toBe(0);
    expect(fake.live()).toBe(0);
  });

  it("forgets a scramble when its last character settles", () => {
    const fake = fakeClock();
    const timers = createPacing(fake.clock);
    let ticks = 0;
    timers.every(20, () => {
      ticks += 1;
      return ticks >= 7;
    });
    fake.advance(1000);
    expect(ticks).toBe(7);
    expect(timers.pending()).toBe(0);
    expect(fake.live()).toBe(0);
  });

  it("holds nothing after a day of page turns", () => {
    const fake = fakeClock();
    const timers = createPacing(fake.clock);
    for (let turn = 0; turn < 5_760; turn += 1) {
      timers.later(150, () => {});
      timers.later(0, () => {
        let settled = 0;
        timers.every(20, () => {
          settled += 1;
          return settled * 40 >= 7 * 40;
        });
      });
      fake.advance(15_000);
      expect(timers.pending()).toBe(0);
    }
    expect(fake.live()).toBe(0);
  });

  it("stop clears whatever is still waiting", () => {
    const fake = fakeClock();
    const timers = createPacing(fake.clock);
    timers.later(10_000, () => {});
    timers.every(20, () => false);
    expect(timers.pending()).toBe(2);
    timers.stop();
    expect(timers.pending()).toBe(0);
    expect(fake.live()).toBe(0);
  });
});

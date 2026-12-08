import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClockTicker } from "@/app/clock/clock-ticker";
import { tickFigure } from "@/clock/format";
import { projectedValue, type ResetAware } from "@/clock/projection";

const harness = vi.hoisted(() => ({ cleanups: [] as Array<() => void> }));

vi.mock("react", () => ({
  useEffect: (run: () => (() => void) | undefined) => {
    const cleanup = run();
    if (typeof cleanup === "function") harness.cleanups.push(cleanup);
  },
}));

const at = new Date("2026-09-09T12:00:00.900Z");
const frames: FrameRequestCallback[] = [];

type FakeCell = ReturnType<typeof fakeCell>;

function fakeCell(base: number, perSecond: number, decimals: number) {
  const period: ResetAware = {
    base,
    at,
    perSecond,
    resetsAt: null,
    after: null,
  };
  let writes = 0;
  let text = "";
  const figure = {
    get textContent() {
      return text;
    },
    set textContent(value: string) {
      writes += 1;
      text = value;
    },
  };
  const element = {
    dataset: {
      clockTickerBaseValue: String(base),
      clockTickerAtValue: at.toISOString(),
      clockTickerPerSecondValue: String(perSecond),
      clockTickerDecimalsValue: String(decimals),
    },
    querySelector: () => figure,
  };
  return {
    element,
    writes: () => writes,
    shown: () => text,
    figure: (now: Date) => tickFigure(projectedValue(period, now), decimals),
  };
}

const debt = () => fakeCell(40_048_535_603_770.5, -96_917.156, 0);
const citizen = () => fakeCell(117_487.342, -0.0003, 2);

function openClock(cells: FakeCell[], reducedMotion = false) {
  vi.stubGlobal("document", {
    querySelectorAll: () => cells.map((cell) => cell.element),
  });
  vi.stubGlobal("window", { matchMedia: () => ({ matches: reducedMotion }) });
  vi.stubGlobal("requestAnimationFrame", (next: FrameRequestCallback) => {
    frames.push(next);
    return frames.length;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {});
  ClockTicker();
}

function drawFrames(count: number) {
  for (let index = 0; index < count; index += 1) {
    const next = frames.shift();
    if (!next) throw new Error("no frame was queued");
    next(0);
  }
}

describe("the clock ticker's writes", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    vi.setSystemTime(at);
    frames.length = 0;
  });

  afterEach(() => {
    for (const cleanup of harness.cleanups.splice(0)) cleanup();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("leaves a cell whose digits have not changed alone", () => {
    const cell = citizen();
    openClock([cell]);
    expect(cell.writes()).toBe(1);
    drawFrames(30);
    expect(cell.writes()).toBe(1);
    expect(cell.shown()).toBe("117,487.34");
  });

  it("writes a cell again when its digits change", () => {
    const cell = debt();
    openClock([cell]);
    expect(cell.writes()).toBe(1);
    expect(cell.shown()).toBe("40,048,535,603,771");
    const later = new Date(at.getTime() + 1000);
    vi.setSystemTime(later);
    drawFrames(1);
    expect(cell.writes()).toBe(2);
    expect(cell.shown()).toBe(cell.figure(later));
  });

  it("still writes every second when motion is reduced", () => {
    const cell = debt();
    openClock([cell], true);
    expect(cell.writes()).toBe(1);
    const later = new Date(at.getTime() + 1000);
    vi.advanceTimersByTime(1000);
    expect(cell.writes()).toBe(2);
    expect(cell.shown()).toBe(cell.figure(later));
  });
});

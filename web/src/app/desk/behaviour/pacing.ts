export type Clock = {
  after: (ms: number, run: () => void) => number;
  repeat: (ms: number, run: () => void) => number;
  cancel: (kind: "after" | "repeat", id: number) => void;
};

export const windowClock: Clock = {
  after: (ms, run) => window.setTimeout(run, ms),
  repeat: (ms, run) => window.setInterval(run, ms),
  cancel: (kind, id) => {
    if (kind === "after") window.clearTimeout(id);
    else window.clearInterval(id);
  },
};

export function createPacing(clock: Clock = windowClock) {
  const held = new Map<number, "after" | "repeat">();

  const forget = (id: number) => held.delete(id);

  return {
    later(ms: number, run: () => void): number {
      const id = clock.after(ms, () => {
        forget(id);
        run();
      });
      held.set(id, "after");
      return id;
    },
    every(ms: number, run: () => boolean): number {
      const id = clock.repeat(ms, () => {
        if (!run()) return;
        clock.cancel("repeat", id);
        forget(id);
      });
      held.set(id, "repeat");
      return id;
    },
    stop(): void {
      for (const [id, kind] of held) clock.cancel(kind, id);
      held.clear();
    },
    pending: (): number => held.size,
  };
}

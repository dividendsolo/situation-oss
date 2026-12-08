const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(text: string) {
  let crc = 0xffffffff;
  for (const byte of new TextEncoder().encode(text)) {
    crc = (CRC_TABLE[(crc ^ byte) & 0xff] as number) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const N = 624;
const M = 397;

export class RubyRandom {
  private state = new Uint32Array(N);
  private index = N + 1;

  constructor(seed: number) {
    this.initGenrand(seed >>> 0);
  }

  private initGenrand(seed: number) {
    this.state[0] = seed >>> 0;
    for (let i = 1; i < N; i++) {
      const prev = this.state[i - 1] as number;
      const x = prev ^ (prev >>> 30);
      this.state[i] =
        ((((x & 0xffff0000) >>> 16) * 1812433253) << 16) +
        (x & 0x0000ffff) * 1812433253 +
        i;
    }
    this.index = N;
  }

  private next32() {
    const mt = this.state;
    if (this.index >= N) {
      for (let k = 0; k < N; k++) {
        const y =
          ((mt[k] as number) & 0x80000000) |
          ((mt[(k + 1) % N] as number) & 0x7fffffff);
        mt[k] =
          (mt[(k + M) % N] as number) ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0);
      }
      this.index = 0;
    }
    let y = mt[this.index++] as number;
    y ^= y >>> 11;
    y ^= (y << 7) & 0x9d2c5680;
    y ^= (y << 15) & 0xefc60000;
    y ^= y >>> 18;
    return y >>> 0;
  }

  float() {
    const a = this.next32() >>> 5;
    const b = this.next32() >>> 6;
    return (a * 67108864 + b) / 9007199254740992;
  }

  below(limit: number) {
    const max = limit - 1;
    let mask = max;
    for (let shift = 1; shift < 32; shift *= 2) mask |= mask >>> shift;
    for (;;) {
      const value = (this.next32() & mask) >>> 0;
      if (value <= max) return value;
    }
  }
}

const roundAway = (value: number) => {
  const f = Math.floor(Math.abs(value));
  const away = Math.abs(value) - f >= 0.5 ? f + 1 : f;
  return value < 0 ? -away : away;
};

export function rubyRound(x: number, digits = 0) {
  if (digits === 0) return roundAway(x);
  if (!Number.isFinite(x)) return x;
  const s = 10 ** digits;
  let f = roundAway(x * s);
  if (x > 0 && (f + 0.5) / s <= x) f += 1;
  if (x < 0 && (f - 0.5) / s >= x) f -= 1;
  return f / s;
}

export const escapeRegex = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\/\-\s#]/g, (c) => `\\${c}`);

export const wordsPattern = (names: string[]) =>
  new RegExp(names.map((n) => `\\b${escapeRegex(n)}\\b`).join("|"), "i");

const sticky = (pattern: RegExp) =>
  new RegExp(pattern.source, `${pattern.flags.replace(/[gy]/g, "")}g`);

export type Found = {
  index: number;
  end: number;
  text: string;
  groups: string[];
};

const found = (m: RegExpExecArray): Found => ({
  index: m.index,
  end: m.index + m[0].length,
  text: m[0],
  groups: Array.from(m),
});

export function matchFrom(text: string, pattern: RegExp, from = 0) {
  if (from > text.length) return null;
  const re = sticky(pattern);
  re.lastIndex = from;
  const m = re.exec(text);
  return m ? found(m) : null;
}

export function scan(text: string, pattern: RegExp): Found[] {
  return Array.from(text.matchAll(sticky(pattern)), (m) =>
    found(m as RegExpExecArray),
  );
}

export const slice = (text: string, start: number, length: number) =>
  start > text.length ? null : text.slice(start, start + length);

export function rubySplit(text: string, pattern: RegExp) {
  const parts = text.split(pattern);
  while (parts.length > 0 && parts[parts.length - 1] === "") parts.pop();
  return parts;
}

export function maxBy<T>(items: T[], key: (item: T) => number) {
  let best: T | undefined;
  let bestKey = Number.NEGATIVE_INFINITY;
  for (const item of items) {
    const k = key(item);
    if (best === undefined || k > bestKey) {
      best = item;
      bestKey = k;
    }
  }
  return best;
}

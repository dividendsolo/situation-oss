import { CLIP_TIMEOUT_MS } from "@/net/timeouts";

export const CLIP_VOLUME = 0.65;

export type ClipCallbacks = {
  played: (durationMs: number) => void;
  ended: () => void;
};

export type ClipPlayer = {
  play: (url: string, callbacks: ClipCallbacks) => void;
  stop: () => void;
};

const fetchBytes = async (url: string) =>
  (
    await fetch(url, { signal: AbortSignal.timeout(CLIP_TIMEOUT_MS) })
  ).arrayBuffer();

export function createClipPlayer(
  audio: () => AudioContext,
  load: (url: string) => Promise<ArrayBuffer> = fetchBytes,
): ClipPlayer {
  const buffers = new Map<string, Promise<AudioBuffer>>();
  let current: AudioBufferSourceNode | null = null;
  let generation = 0;

  const decoded = (url: string) => {
    const cached = buffers.get(url);
    if (cached) return cached;
    const entry = load(url)
      .then((bytes) => audio().decodeAudioData(bytes))
      .catch((error: unknown) => {
        buffers.delete(url);
        throw error;
      });
    buffers.set(url, entry);
    return entry;
  };

  const play = (url: string, { played, ended }: ClipCallbacks) => {
    const token = ++generation;
    decoded(url)
      .then((buffer) => {
        if (token !== generation) return;
        const context = audio();
        if (context.state === "suspended") return ended();
        const gain = context.createGain();
        gain.gain.value = CLIP_VOLUME;
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.onended = ended;
        source.connect(gain).connect(context.destination);
        source.start();
        current = source;
        played(buffer.duration * 1000);
      })
      .catch(() => ended());
  };

  const stop = () => {
    generation += 1;
    const source = current;
    current = null;
    if (!source) return;
    source.onended = null;
    try {
      source.stop();
    } catch {}
  };

  return { play, stop };
}

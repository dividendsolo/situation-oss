const clip = (name: string) => `/audio/${name}.mp3`;

export const PING_SOUNDS: Record<string, string[]> = {
  airdefense: [clip("air-defense"), clip("air-defense-cram")],
  gunfire: [clip("gunfire-1"), clip("gunfire-2")],
  missile: [clip("missile-launch"), clip("missile-2"), clip("missile-3")],
  drone: [clip("drone-1"), clip("drone-2"), clip("drone-3")],
  jets: [clip("jets-1"), clip("jets-2")],
  balloon: [clip("balloon")],
  explosion: [clip("explosion-1"), clip("explosion-2"), clip("explosion-3")],
  internet: [clip("internet")],
  gps: [clip("gps")],
  cyber: [clip("cyber")],
  aihacking: [clip("ai-hacking")],
  ew: [clip("ew-1"), clip("ew-2"), clip("ew-3")],
  honk: [clip("clown-horn")],
  siren: [clip("siren-devonport"), clip("siren-classic")],
  weather: [clip("weather")],
  power: [clip("power-out")],
  outbreak: [clip("outbreak")],
};

export type SoundMode = "all" | "kinetic" | "off";

const KINETIC_SOUNDS: readonly string[] = [
  "airdefense",
  "gunfire",
  "missile",
  "drone",
  "jets",
  "balloon",
  "explosion",
  "siren",
  "weather",
];

export const playsInMode = (sound: string, mode: SoundMode): boolean =>
  mode === "all" || (mode === "kinetic" && KINETIC_SOUNDS.includes(sound));

export const nextMode = (mode: SoundMode): SoundMode =>
  mode === "all" ? "kinetic" : mode === "kinetic" ? "off" : "all";

export const readMode = (stored: string | null): SoundMode =>
  stored === "on" || stored === "all"
    ? "all"
    : stored === "kinetic"
      ? "kinetic"
      : "off";

export const storeMode = (mode: SoundMode): string =>
  mode === "all" ? "on" : mode;

export const modeLabel = (mode: SoundMode): string =>
  mode === "all"
    ? "Sound: all"
    : mode === "kinetic"
      ? "Sound: kinetic only"
      : "Sound: off";

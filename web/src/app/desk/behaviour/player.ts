export type SoundPlayer = {
  mute(): void;
  unMute(): void;
  setVolume(volume: number): void;
};

export type SoundState = {
  audible: boolean;
  folded: boolean;
  media: boolean;
};

export const SOUND_VOLUME = 100;

const YOUTUBE = /^https:\/\/(?:www\.)?(?:youtube-nocookie\.com|youtube\.com)\//;

export const isYouTubeChannel = (url: string) => YOUTUBE.test(url);

export const soundWanted = (state: SoundState) =>
  state.audible && !state.folded && !state.media;

export function applySound(player: SoundPlayer | null, state: SoundState) {
  if (!player) return;
  if (!soundWanted(state)) {
    player.mute();
    return;
  }
  player.unMute();
  player.setVolume(SOUND_VOLUME);
}

type PlayerEvent = { target: SoundPlayer };
type PlayerOptions = { events: { onReady: (event: PlayerEvent) => void } };

export type YouTubeApi = {
  Player: new (element: HTMLElement, options: PlayerOptions) => SoundPlayer;
};

type ApiHost = {
  YT?: YouTubeApi;
  onYouTubeIframeAPIReady?: () => void;
};

let loading: Promise<YouTubeApi> | null = null;

export function loadYouTubeApi(
  host: ApiHost = globalThis as ApiHost,
  doc: Document = document,
): Promise<YouTubeApi> {
  if (host.YT) return Promise.resolve(host.YT);
  loading ??= new Promise<YouTubeApi>((resolve) => {
    const previous = host.onYouTubeIframeAPIReady;
    host.onYouTubeIframeAPIReady = () => {
      previous?.();
      if (host.YT) resolve(host.YT);
    };
    const script = doc.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    doc.head.append(script);
  });
  return loading;
}

export type StoryVideo = {
  preload: string;
  src: string;
  load: () => void;
};

export async function reachedStory(
  video: StoryVideo,
  fetchCut: () => Promise<Blob>,
  objectUrl: (cut: Blob) => string,
) {
  try {
    const cut = await fetchCut();
    video.preload = "auto";
    video.src = objectUrl(cut);
  } catch {
    video.preload = "auto";
  }
  video.load();
}

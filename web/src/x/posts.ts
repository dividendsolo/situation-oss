export type XMedia = {
  media_key: string;
  type: string;
  url?: string;
  preview_image_url?: string;
  variants?: { content_type?: string; bit_rate?: number; url: string }[];
};

export type XPost = {
  id: string;
  text?: string;
  created_at?: string;
  author_id?: string;
  note_tweet?: { text?: string };
  attachments?: { media_keys?: string[] };
  referenced_tweets?: { type: string; id: string }[];
};

export type XTimeline = {
  data?: XPost[];
  includes?: {
    media?: XMedia[];
    tweets?: XPost[];
    users?: { id: string; username: string }[];
  };
};

export type References = {
  tweets: Map<string, XPost>;
  users: Map<string, string>;
};

export type Media = {
  mediaType: "photo" | "video";
  mediaUrl: string | null;
  mediaPreviewUrl: string | null;
};

export const MAX_POST_CHARS = 500;

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
};

export function cleanText(text: string) {
  const unlinked = text.replace(/\s*(https:\/\/t\.co\/\w+\s*)+$/, "");
  const decoded = unlinked.replace(
    /&(amp|lt|gt|quot|#39);/g,
    (entity) => ENTITIES[entity] ?? entity,
  );
  return decoded
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[‼❗]️?(?:\s*[‼❗]️?)+/g, "‼️");
}

export function referencesOf(timeline: XTimeline | null): References {
  return {
    tweets: new Map(
      (timeline?.includes?.tweets ?? []).map((tweet) => [tweet.id, tweet]),
    ),
    users: new Map(
      (timeline?.includes?.users ?? []).map((user) => [user.id, user.username]),
    ),
  };
}

export function mediaIndex(media: XMedia[] | undefined) {
  return new Map((media ?? []).map((item) => [item.media_key, item]));
}

const bodyOf = (post: XPost) =>
  cleanText(post.note_tweet?.text ?? post.text ?? "");

export function quotedPost(post: XPost, refs: References) {
  const ref = post.referenced_tweets?.find(
    (reference) => reference.type === "quoted",
  );
  return ref ? refs.tweets.get(ref.id) : undefined;
}

export type Parts = {
  title: string;
  quoteAuthor: string | null;
  quoteText: string | null;
};

export function partsOf(
  post: XPost,
  refs: References,
  ownHandles: string[],
): Parts | null {
  const title = bodyOf(post);
  const quoted = quotedPost(post, refs);
  if (!quoted) return { title, quoteAuthor: null, quoteText: null };
  const quoteAuthor =
    (quoted.author_id && refs.users.get(quoted.author_id)) || null;
  const quoteText = bodyOf(quoted).slice(0, MAX_POST_CHARS);
  const echoOfOwnRoster =
    title === "" &&
    quoteAuthor !== null &&
    ownHandles.some(
      (handle) => handle.toLowerCase() === quoteAuthor.toLowerCase(),
    );
  return echoOfOwnRoster ? null : { title, quoteAuthor, quoteText };
}

export function mediaOf(post: XPost, media: Map<string, XMedia>): Media | null {
  const item = (post.attachments?.media_keys ?? [])
    .map((key) => media.get(key))
    .find((found) => found !== undefined);
  if (!item) return null;
  if (item.type === "photo") {
    return {
      mediaType: "photo",
      mediaUrl: item.url ?? null,
      mediaPreviewUrl: item.url ?? null,
    };
  }
  if (item.type === "video" || item.type === "animated_gif") {
    const best = (item.variants ?? [])
      .filter((variant) => variant.content_type === "video/mp4")
      .sort((a, b) => (b.bit_rate ?? 0) - (a.bit_rate ?? 0))[0];
    const preview = item.preview_image_url ?? null;
    return best
      ? { mediaType: "video", mediaUrl: best.url, mediaPreviewUrl: preview }
      : { mediaType: "photo", mediaUrl: preview, mediaPreviewUrl: preview };
  }
  return null;
}

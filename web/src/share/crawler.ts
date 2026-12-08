export const AI_CRAWLER_UA =
  /GPTBot|OAI-SearchBot|ChatGPT-User|ClaudeBot|Claude-User|Claude-SearchBot|anthropic-ai|PerplexityBot|Perplexity-User|Google-Extended|GoogleOther|Googlebot|bingbot|Bytespider|CCBot|meta-externalagent|meta-externalfetcher|Amazonbot|Applebot|cohere-ai|MistralAI|DuckAssistBot|DuckDuckBot|YouBot|Kimi-SearchBot/;

export const LINK_PREVIEW_UA =
  /[\w-]+-Google|Google-[\w-]+|Slurp|DuckDuckBot|baiduspider|yandex|sogou|bitlybot|tumblr|vkShare|quora link preview|redditbot|ia_archiver|Bingbot|BingPreview|applebot|facebookexternalhit|facebookcatalog|Facebot|Twitterbot|LinkedInBot|Slackbot|Slack-ImgProxy|Discordbot|WhatsApp|TelegramBot|SkypeUriPreview|Iframely|Embedly|Mastodon|Cardyb|Yeti|googleweblight/i;

export const GENERIC_BOT_UA =
  /[Bb]ot(?:\/|;|\))|[Cc]rawler|[Ss]pider|\+https?:\/\//;

export const BLOCKING_METADATA_UA = new RegExp(
  `${AI_CRAWLER_UA.source}|${LINK_PREVIEW_UA.source}`,
  "i",
);

export const isAiCrawler = (userAgent: string) =>
  userAgent !== "" && AI_CRAWLER_UA.test(userAgent);

export const isLinkPreviewer = (userAgent: string) =>
  BLOCKING_METADATA_UA.test(userAgent) || GENERIC_BOT_UA.test(userAgent);

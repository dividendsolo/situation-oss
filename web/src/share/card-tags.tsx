import { CARD_HEIGHT, CARD_WIDTH, cardImagePath, type ShareCard } from "./card";
import { type SharedLine, shareTitle, truncate } from "./share";

export function ShareCardTags({
  line,
  card,
  base,
  token = null,
}: {
  line: SharedLine;
  card: ShareCard;
  base: string;
  token?: string | null;
}) {
  const image =
    line.mediaPreviewUrl ?? `${base}${cardImagePath(line.id, token)}`;
  return (
    <>
      <meta property="og:title" content={truncate(shareTitle(line), 160)} />
      <meta property="og:description" content={`${line.source} · SITUATION`} />
      <meta property="og:site_name" content="SITUATION" />
      <meta property="og:url" content={`${base}/s/${line.id}`} />
      <meta property="og:image" content={image} />
      {line.mediaPreviewUrl ? null : (
        <>
          <meta property="og:image:alt" content={card.headline} />
          <meta property="og:image:width" content={`${CARD_WIDTH}`} />
          <meta property="og:image:height" content={`${CARD_HEIGHT}`} />
        </>
      )}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:image" content={image} />
    </>
  );
}

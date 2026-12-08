export type QuotedLine = {
  title: string;
  quoteAuthor?: string | null;
  quoteText?: string | null;
};

const author = (line: QuotedLine) =>
  line.quoteAuthor ? `@${line.quoteAuthor}` : "QT";

export const bareQuote = (line: QuotedLine) =>
  `⟳ ${author(line)}: ${line.quoteText ?? ""}`;

export const storedTitle = (line: QuotedLine) =>
  line.quoteText == null
    ? line.title
    : line.title !== ""
      ? `${line.title} ${line.quoteText}`
      : bareQuote(line);

export function ownWords(line: QuotedLine) {
  const text =
    line.title !== "" || line.quoteText == null ? line.title : bareQuote(line);
  return text.replace(/ {2,}/g, " ").trim();
}

export function wireTitle(line: QuotedLine): {
  main: string;
  quoted: string | null;
} {
  if (line.quoteText == null) return { main: line.title, quoted: null };
  if (line.title === "") return { main: bareQuote(line), quoted: null };
  return {
    main: line.title,
    quoted: `QT${line.quoteAuthor ? ` @${line.quoteAuthor}` : ""}: ${line.quoteText}`,
  };
}

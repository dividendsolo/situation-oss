import type { QuotedLine } from "@/wire/quote";

const QUOTED = /^QT(?: @([^:]*))?:\s*([\s\S]*)$/;
const BARE = /^⟳ (?:@([^:]*)|QT): ([\s\S]*)$/;

export function quotedLine(title: string): QuotedLine {
  const at = title.indexOf(" «QT");
  if (at >= 0) {
    const main = title.slice(0, at);
    const inner = `QT${title.slice(at + 4)}`.replace(/»$/, "");
    const match = QUOTED.exec(inner);
    return match
      ? {
          title: main,
          quoteAuthor: match[1] ?? null,
          quoteText: match[2] ?? "",
        }
      : { title: main };
  }
  const bare = BARE.exec(title);
  if (bare) {
    return {
      title: "",
      quoteAuthor: bare[1] ?? null,
      quoteText: bare[2] ?? "",
    };
  }
  return { title };
}

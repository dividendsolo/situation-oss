export const sameMarkup = (html: string) =>
  html
    .replace(/&#x27;/g, "&#39;")
    .replace(
      / (data-fresh|data-mapped|data-hot|hidden)(?==|\s|>)(="")?/g,
      " $1",
    )
    .replace(/&quot;/g, '"')
    .replace(/<(\w+)([^<>]*?)\/>/g, "<$1$2></$1>");

type HeaderReader = { get: (name: string) => string | null };

export function ownFrame(headers: HeaderReader): boolean {
  return (
    headers.get("sec-fetch-dest") === "iframe" &&
    headers.get("sec-fetch-site") === "same-origin"
  );
}

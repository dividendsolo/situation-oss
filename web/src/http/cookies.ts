export const cookieOf = (header: string | null, name: string) => {
  for (const part of (header ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0 && part.slice(0, at).trim() === name)
      return part.slice(at + 1).trim();
  }
  return null;
};

export const cookieJar = (header: string | null) => ({
  has: (name: string) => cookieOf(header, name) !== null,
  get: (name: string) => cookieOf(header, name),
});

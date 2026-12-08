export const SHARED_PARAM = "h";
export const SHARED_CLASS = "wire-new";

export type SharedLine = {
  id: string | null;
  landing: (firstPaint: boolean) => boolean;
};

export type SharedLineDeps = {
  search?: () => string;
  pathname?: () => string;
  hash?: () => string;
  replace?: (url: string) => void;
  scroll?: (row: HTMLElement) => void;
};

export function sharedIdOf(search: string): string | null {
  return new URLSearchParams(search).get(SHARED_PARAM) || null;
}

export function withoutShared(search: string): string {
  const params = new URLSearchParams(search);
  params.delete(SHARED_PARAM);
  const rest = params.toString();
  return rest ? `?${rest}` : "";
}

export function findSharedRow(
  root: ParentNode,
  id: string,
): HTMLElement | null {
  const rows = root.querySelectorAll<HTMLLIElement>(
    ".wire > li[data-headline-id]",
  );
  for (const row of rows) {
    if (row.dataset.headlineId === id) return row;
  }
  return null;
}

export function startSharedLine(
  root: ParentNode,
  {
    search = () => window.location.search,
    pathname = () => window.location.pathname,
    hash = () => window.location.hash,
    replace = (url: string) => history.replaceState(null, "", url),
    scroll = (row: HTMLElement) =>
      row.scrollIntoView({
        block: "center",
        inline: "center",
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
      }),
  }: SharedLineDeps = {},
): SharedLine {
  const id = sharedIdOf(search());
  let found = false;
  return {
    id,
    landing(firstPaint) {
      const row = id ? findSharedRow(root, id) : null;
      if (!row) return false;
      if (found && !firstPaint) return false;
      if (!found) {
        found = true;
        replace(`${pathname()}${withoutShared(search())}${hash()}`);
      }
      row.classList.add(SHARED_CLASS);
      scroll(row);
      return true;
    },
  };
}

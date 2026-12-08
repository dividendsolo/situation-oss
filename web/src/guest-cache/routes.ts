export const LANDING_QUERY_KEYS = ["error", "mode"];

export const DESK_QUERY_KEYS = ["h", "share_open"];

export const DESK_REFRESH_QUERY_KEYS: readonly string[] = ["h"];

export const MAP_QUERY_KEYS = ["h", "view", "v", "switch", "moves"];

export const BOARD_QUERY_KEYS = ["h", "moves"];

export type GuestPage = { key: string; readKeys: readonly string[] };

export const guestCopyKey = (path: string, ownFrame = false) =>
  ownFrame ? `${path}?ownFrame` : path;

const EXACT = new Map<string, readonly string[]>([
  ["/", LANDING_QUERY_KEYS],
  ["/desk", DESK_QUERY_KEYS],
  ["/desk/refresh", DESK_REFRESH_QUERY_KEYS],
  ["/map", MAP_QUERY_KEYS],
  ["/map/board", MAP_QUERY_KEYS],
]);

const MAP_PAGES = [
  /^\/map\/[^/]+$/,
  /^\/map\/[^/]+\/embed$/,
  /^\/map\/[^/]+\/board$/,
];

export function guestPageOf(
  pathname: string,
  ownFrame = false,
): GuestPage | null {
  const exact = EXACT.get(pathname);
  if (exact) return { key: pathname, readKeys: exact };
  if (MAP_PAGES.some((pattern) => pattern.test(pathname))) {
    return { key: guestCopyKey(pathname, ownFrame), readKeys: MAP_QUERY_KEYS };
  }
  return null;
}

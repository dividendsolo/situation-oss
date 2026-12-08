const ASSET_PREFIXES = ["/_next/", "/errors/", "/audio/", "/fonts/"];
const ASSET_FILES = [
  "/manifest.json",
  "/robots.txt",
  "/llms.txt",
  "/SKILL.md",
  "/board_water.geojson",
  "/water_normals.jpg",
  "/scroll-story-web.mp4",
  "/scroll-story-poster.jpg",
];
const ASSET_EXTENSIONS = /\.(?:png|svg|ico|jpg|jpeg|webp|geojson|mp4|woff2?)$/;

export function isAsset(pathname: string) {
  if (ASSET_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return true;
  if (ASSET_FILES.includes(pathname)) return true;
  return ASSET_EXTENSIONS.test(pathname);
}

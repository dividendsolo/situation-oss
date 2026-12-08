import { get } from "node:http";
import { DAILY_PATH } from "@/daily/page-copy";
import { SEARCH_PAGES } from "@/search-pages/pages";

export const WARM_PATHS = [
  ...SEARCH_PAGES.map((page) => page.path),
  DAILY_PATH,
];

const WARM_MS = 5_000;

const warmOne = (host: string, port: number, path: string, limitMs: number) =>
  new Promise<void>((done) => {
    const probe = get({ host, port, path, timeout: limitMs }, (reply) => {
      reply.once("end", done);
      reply.once("close", done);
      reply.resume();
    });
    probe.on("timeout", () => probe.destroy(new Error("no answer")));
    probe.on("error", () => done());
  });

export const warmUp = async (
  host: string,
  port: number,
  paths: readonly string[],
  limitMs = WARM_MS,
) => {
  await Promise.all(paths.map((path) => warmOne(host, port, path, limitMs)));
};

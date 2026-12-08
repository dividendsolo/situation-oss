import {
  createServer,
  request as httpRequest,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { firstTouchCookie, firstTouchOf } from "@/analytics/first-touch";
import { answersAtOnce, type Door } from "./door";
import {
  createGuestCopies,
  encodingFor,
  type GuestCopy,
  packCopy,
  REDIRECT,
} from "./guest-bytes";
import { guestPageFor, pageRequestOf, searchOf } from "./guest-page";

export type BalancerInput = {
  port: number;
  host: string;
  upstreamHost: string;
  upstreams: number[];
  door: Door;
  now?: () => Date;
};

export type Balancer = {
  listening: Promise<number>;
  up: (port: number) => void;
  down: (port: number) => void;
  close: () => Promise<void>;
};

type Build = {
  bucket: number;
  land: (copy: GuestCopy | null) => void;
};

export function startBalancer({
  port,
  host,
  upstreamHost,
  upstreams,
  door,
  now = () => new Date(),
}: BalancerInput): Balancer {
  const down = new Set<number>();
  const pages = new Map(upstreams.map((one) => [one, 0]));
  const waiting: (() => void)[] = [];
  const copies = createGuestCopies();
  let turn = 0;

  const held = (one: number) => pages.get(one) ?? 0;

  const pick = (needsRoom: boolean) => {
    const live = upstreams.filter((one) => !down.has(one));
    let best: number | undefined;
    for (let step = 0; step < live.length; step += 1) {
      const one = live[(turn + step) % live.length];
      if (needsRoom && held(one) >= door.slots) continue;
      if (best === undefined || held(one) < held(best)) best = one;
    }
    return best;
  };

  const admit = () => {
    while (waiting.length > 0 && pick(true) !== undefined) waiting.shift()?.();
  };

  const refuse = (answer: ServerResponse, status: number, why: string) => {
    answer.writeHead(status, { "content-type": "text/plain" });
    answer.end(why);
  };

  const busy = (answer: ServerResponse) => {
    answer.writeHead(503, {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "retry-after": "1",
    });
    answer.end(door.busyPage);
  };

  const guestAnswer = (
    client: IncomingMessage,
    answer: ServerResponse,
    copy: GuestCopy,
  ) => {
    if (answer.destroyed) return;
    const encoding = encodingFor(client.headers["accept-encoding"]);
    const body = copy.bodies[encoding];
    const headers: [string, string][] = [...copy.headers];
    if (encoding !== "identity") headers.push(["content-encoding", encoding]);
    headers.push(["content-length", String(body.length)]);
    const touch = firstTouchOf(pageRequestOf(client), now());
    if (touch) headers.push(["set-cookie", firstTouchCookie(touch)]);
    answer.writeHead(copy.status, headers.flat());
    answer.end(body);
  };

  const forward = (
    client: IncomingMessage,
    answer: ServerResponse,
    target: number,
    tries: number,
    build: Build | null,
  ) => {
    const bodyless = client.method === "GET" || client.method === "HEAD";
    turn += 1;
    pages.set(target, held(target) + 1);
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      pages.set(target, held(target) - 1);
      admit();
    };
    const upstream = httpRequest(
      {
        host: upstreamHost,
        port: target,
        method: client.method,
        path: client.url,
        headers: build
          ? { ...client.headers, "accept-encoding": "identity" }
          : client.headers,
        agent: false,
      },
      (reply) => {
        if (!build) {
          reply.once("end", finish);
          reply.once("close", finish);
          if (answer.destroyed) {
            reply.resume();
            return;
          }
          answer.once("close", () => {
            if (answer.writableFinished) return;
            reply.unpipe(answer);
            reply.resume();
          });
          answer.writeHead(reply.statusCode ?? 502, reply.headers);
          reply.pipe(answer);
          return;
        }
        const chunks: Buffer[] = [];
        reply.on("data", (chunk: Buffer) => chunks.push(chunk));
        reply.once("close", () => {
          finish();
          build.land(null);
        });
        reply.once("end", () => {
          finish();
          const body = Buffer.concat(chunks);
          const copy = packCopy(
            build.bucket,
            reply.statusCode,
            reply.headers,
            body,
            searchOf(client.url),
          );
          build.land(copy);
          if (answer.destroyed) return;
          if (copy) {
            guestAnswer(client, answer, copy);
            return;
          }
          answer.writeHead(reply.statusCode ?? 502, reply.headers);
          answer.end(body);
        });
      },
    );
    upstream.on("error", (error: NodeJS.ErrnoException) => {
      finish();
      if (error.code === "ECONNREFUSED") down.add(target);
      if (answer.headersSent || answer.destroyed) {
        build?.land(null);
        answer.destroy();
        return;
      }
      const next = bodyless && tries > 1 ? pick(false) : undefined;
      if (next === undefined) {
        build?.land(null);
        refuse(answer, 502, "a web process did not answer");
        return;
      }
      forward(client, answer, next, tries - 1, build);
    });
    if (bodyless) upstream.end();
    else client.pipe(upstream);
  };

  const enter = (
    client: IncomingMessage,
    answer: ServerResponse,
    build: Build | null,
  ) => {
    const tries = upstreams.length;
    const target = pick(!answersAtOnce(client.url));
    if (target !== undefined) {
      forward(client, answer, target, tries, build);
      return;
    }
    if (pick(false) === undefined) {
      build?.land(null);
      refuse(answer, 503, "no web process is answering");
      return;
    }
    const leave = () => {
      clearTimeout(patience);
      const at = waiting.indexOf(keep);
      if (at >= 0) waiting.splice(at, 1);
    };
    const keep = () => {
      leave();
      answer.off("close", gone);
      const next = pick(true);
      if (next === undefined) {
        build?.land(null);
        busy(answer);
      } else forward(client, answer, next, tries, build);
    };
    const patience = setTimeout(() => {
      leave();
      answer.off("close", gone);
      build?.land(null);
      busy(answer);
    }, door.patienceMs);
    const gone = () => {
      leave();
      build?.land(null);
    };
    answer.once("close", gone);
    waiting.push(keep);
  };

  const server = createServer((client, answer) => {
    const page = guestPageFor(client);
    if (!page) {
      enter(client, answer, null);
      return;
    }
    const asked = searchOf(client.url) !== "";
    const shares = (copy: GuestCopy) => copy.status !== REDIRECT || !asked;
    const copyTurn = copies.turn(page.key, now());
    if ("copy" in copyTurn) {
      if (shares(copyTurn.copy)) guestAnswer(client, answer, copyTurn.copy);
      else enter(client, answer, null);
      return;
    }
    if ("wait" in copyTurn) {
      let settled = false;
      const done = (copy: GuestCopy | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(patience);
        if (answer.destroyed) return;
        if (copy && shares(copy)) guestAnswer(client, answer, copy);
        else enter(client, answer, null);
      };
      const patience = setTimeout(() => {
        if (settled) return;
        settled = true;
        busy(answer);
      }, door.patienceMs);
      answer.once("close", () => done(null));
      void copyTurn.wait.then(done);
      return;
    }
    enter(client, answer, { bucket: copyTurn.bucket, land: copyTurn.land });
  });

  const listening = new Promise<number>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      const address = server.address();
      resolve(typeof address === "object" && address ? address.port : port);
    });
  });

  return {
    listening,
    up: (one) => {
      down.delete(one);
      admit();
    },
    down: (one) => {
      down.add(one);
    },
    close: () =>
      new Promise((resolve) => {
        if (!server.listening) {
          resolve();
          return;
        }
        server.closeIdleConnections();
        server.close(() => resolve());
      }),
  };
}

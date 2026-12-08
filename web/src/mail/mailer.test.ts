import { createServer, type Server } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { envMailer } from "./mailer";

type Received = { from: string; to: string[]; data: string };

let server: Server | undefined;

afterEach(() => {
  server?.close();
  server = undefined;
});

function smtpCatcher(): Promise<{ port: number; received: Received[] }> {
  const received: Received[] = [];
  server = createServer((socket) => {
    let mail: Received = { from: "", to: [], data: "" };
    let inData = false;
    let buffer = "";
    socket.write("220 catcher\r\n");
    socket.on("data", (chunk) => {
      buffer += chunk.toString();
      let end = buffer.indexOf("\r\n");
      while (end >= 0) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (inData) {
          if (line === ".") {
            inData = false;
            received.push(mail);
            mail = { from: "", to: [], data: "" };
            socket.write("250 queued\r\n");
          } else mail.data += `${line}\n`;
        } else if (/^(EHLO|HELO)/i.test(line)) socket.write("250 catcher\r\n");
        else if (/^MAIL FROM:/i.test(line)) {
          mail.from = line.slice(10);
          socket.write("250 ok\r\n");
        } else if (/^RCPT TO:/i.test(line)) {
          mail.to.push(line.slice(8));
          socket.write("250 ok\r\n");
        } else if (/^DATA/i.test(line)) {
          inData = true;
          socket.write("354 go\r\n");
        } else if (/^QUIT/i.test(line)) {
          socket.end("221 bye\r\n");
        } else socket.write("250 ok\r\n");
        end = buffer.indexOf("\r\n");
      }
    });
  });
  return new Promise((resolve) => {
    server?.listen(0, "127.0.0.1", () => {
      const address = server?.address();
      resolve({
        port: typeof address === "object" && address ? address.port : 0,
        received,
      });
    });
  });
}

describe("envMailer", () => {
  it("sends through the SMTP host and port the environment sets, with no auth", async () => {
    const { port, received } = await smtpCatcher();
    const send = envMailer({ SMTP_HOST: "127.0.0.1", SMTP_PORT: String(port) });
    await send({
      to: "reader@example.test",
      subject: "Sign in to Situation",
      text: "Open http://localhost/link to sign in.",
    });
    expect(received).toHaveLength(1);
    expect(received[0].to).toEqual(["<reader@example.test>"]);
    expect(received[0].data).toContain("Subject: Sign in to Situation");
    expect(received[0].data).toContain("http://localhost/link");
  });

  it("builds the Resend transport when no SMTP host is set", () => {
    expect(() => envMailer({ RESEND_API_KEY: "re_test" })).not.toThrow();
  });

  it("writes the mail to the server log when no mail key is set, so a self-hosted copy still signs in", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      await envMailer({})({
        to: "reader@example.test",
        subject: "Sign in to Situation",
        text: "Open http://localhost/link to sign in.",
      });
      const written = log.mock.calls.flat().join("\n");
      expect(written).toContain("reader@example.test");
      expect(written).toContain("Sign in to Situation");
      expect(written).toContain("http://localhost/link");
    } finally {
      log.mockRestore();
    }
  });

  it("gives up on a mail server that answers the TCP call and then says nothing", async () => {
    const silent = createServer(() => {});
    const port = await new Promise<number>((resolve) => {
      silent.listen(0, "127.0.0.1", () => {
        const address = silent.address();
        resolve(typeof address === "object" && address ? address.port : 0);
      });
    });
    server = silent;
    const send = envMailer(
      { SMTP_HOST: "127.0.0.1", SMTP_PORT: String(port) },
      { greetingMs: 300, socketMs: 500, connectionMs: 500 },
    );
    const started = Date.now();
    await expect(
      send({
        to: "reader@example.test",
        subject: "Sign in to Situation",
        text: "Open http://localhost/link to sign in.",
      }),
    ).rejects.toThrow();
    expect(Date.now() - started).toBeLessThan(4000);
  }, 15000);
});

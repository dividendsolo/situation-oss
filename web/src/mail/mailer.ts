import nodemailer from "nodemailer";
import type { Env } from "@/config/env";

export type Mail = {
  to: string;
  subject: string;
  text: string;
  html?: string;
  headers?: Record<string, string>;
};

export type SendMail = (mail: Mail) => Promise<void>;

export type SmtpTimeouts = {
  connectionMs: number;
  greetingMs: number;
  socketMs: number;
};

export const SMTP_TIMEOUTS: SmtpTimeouts = {
  connectionMs: 10_000,
  greetingMs: 10_000,
  socketMs: 20_000,
};

export const FROM = "Situation Daily <daily@resend.dividendsolo.com>";

const timeoutsFor = (timeouts: Partial<SmtpTimeouts> = {}) => ({
  connectionTimeout: timeouts.connectionMs ?? SMTP_TIMEOUTS.connectionMs,
  greetingTimeout: timeouts.greetingMs ?? SMTP_TIMEOUTS.greetingMs,
  socketTimeout: timeouts.socketMs ?? SMTP_TIMEOUTS.socketMs,
});

export function resendSmtp(
  apiKey = process.env.RESEND_API_KEY ?? "",
  timeouts: Partial<SmtpTimeouts> = {},
): SendMail {
  const transport = nodemailer.createTransport({
    host: "smtp.resend.com",
    port: 587,
    auth: { user: "resend", pass: apiKey },
    ...timeoutsFor(timeouts),
  });
  return async (mail) => {
    await transport.sendMail({ from: FROM, ...mail });
  };
}

function smtpRelay(
  host: string,
  port: number,
  timeouts: Partial<SmtpTimeouts> = {},
): SendMail {
  const transport = nodemailer.createTransport({
    host,
    port,
    secure: false,
    ignoreTLS: true,
    ...timeoutsFor(timeouts),
  });
  return async (mail) => {
    await transport.sendMail({ from: FROM, ...mail });
  };
}

const logMailer: SendMail = async (mail) => {
  console.log(
    `mail is off (no RESEND_API_KEY or SMTP_HOST); to ${mail.to}: ${mail.subject}\n${mail.text}`,
  );
};

export function envMailer(
  env: Env = process.env,
  timeouts: Partial<SmtpTimeouts> = {},
): SendMail {
  if (env.SMTP_HOST)
    return smtpRelay(env.SMTP_HOST, Number(env.SMTP_PORT || 25), timeouts);
  if (env.RESEND_API_KEY) return resendSmtp(env.RESEND_API_KEY, timeouts);
  return logMailer;
}

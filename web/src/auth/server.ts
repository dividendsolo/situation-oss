import { serverEnv } from "@/config/env";
import { getDb } from "@/db/server";
import { envMailer, type SendMail } from "@/mail/mailer";
import { rollbackLogFromEnv } from "@/rollback/log";
import { type Auth, createAuth } from "./auth";

let auth: Auth | undefined;
let mailer: SendMail | undefined;

const sendMail: SendMail = (mail) => {
  mailer ??= envMailer();
  return mailer(mail);
};

export function getAuth() {
  const { baseURL, secret } = serverEnv();
  auth ??= createAuth({
    db: getDb(),
    sendMail,
    baseURL,
    secret,
    rollbackLog: rollbackLogFromEnv(process.env),
  });
  return auth;
}

import bcrypt from "bcryptjs";
import { hashPassword, verifyPassword } from "better-auth/crypto";

const isBcrypt = (hash: string) => /^\$2[aby]\$/.test(hash);

export const passwords = {
  hash: hashPassword,
  verify: ({ hash, password }: { hash: string; password: string }) =>
    isBcrypt(hash)
      ? bcrypt.compare(password, hash)
      : verifyPassword({ hash, password }),
};

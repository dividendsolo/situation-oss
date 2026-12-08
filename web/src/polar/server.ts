import { createPolar } from "./polar";

export const polarEnv = () => process.env;

export const getPolar = () => createPolar(polarEnv());

export const siteUrl = () => process.env.BETTER_AUTH_URL ?? "";

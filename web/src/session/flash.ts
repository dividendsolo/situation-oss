export const FLASH_EMAIL = "flash_email";
export const FLASH_ALERT = "flash_alert";

const FLASH_SECONDS = 60;

const attributes = (maxAge: number) =>
  `Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax; Secure`;

const flashCookie = (name: string, value: string, maxAge: number) =>
  `${name}=${value}; ${attributes(maxAge)}`;

export const flashEmailCookie = (email: string) =>
  flashCookie(FLASH_EMAIL, encodeURIComponent(email), FLASH_SECONDS);

export const clearFlashEmailCookie = flashCookie(FLASH_EMAIL, "", 0);

export const flashAlertCookie = (alert: string) =>
  flashCookie(FLASH_ALERT, encodeURIComponent(alert), FLASH_SECONDS);

export const clearFlashAlertCookie = flashCookie(FLASH_ALERT, "", 0);

function decode(value: string | undefined) {
  if (!value) return "";
  try {
    return decodeURIComponent(value);
  } catch {
    return "";
  }
}

export const readFlashEmail = (value: string | undefined) => decode(value);

export const readFlashAlert = (value: string | undefined) => decode(value);

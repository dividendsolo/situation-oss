export const CHECKOUT_CLOSED = "Checkout is not open yet.";

export const CHECKOUT_DOWN =
  "Checkout is down for a moment. Try again shortly.";

export const CHECKOUT_ALERTS: string[] = [CHECKOUT_CLOSED, CHECKOUT_DOWN];

export const knownCheckoutAlert = (message: string) =>
  CHECKOUT_ALERTS.includes(message) ? message : null;

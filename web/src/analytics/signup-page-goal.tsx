"use client";

import { useEffect } from "react";
import { type GoalName, sendGoal } from "./goals";

export const SIGNUP_PAGE = "signup_page" satisfies GoalName;

const SEEN_KEY = `situation_${SIGNUP_PAGE}`;

function firstThisVisit() {
  try {
    if (sessionStorage.getItem(SEEN_KEY)) return false;
    sessionStorage.setItem(SEEN_KEY, "1");
  } catch {}
  return true;
}

export function SignupPageGoal({ site }: { site: string | null }) {
  useEffect(() => {
    if (!firstThisVisit()) return;
    sendGoal(SIGNUP_PAGE, site);
  }, [site]);
  return null;
}

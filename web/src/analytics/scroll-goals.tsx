"use client";

import { useEffect } from "react";
import { type GoalName, goalName, sendGoal } from "./goals";

export const SCROLL_GOAL_ATTRIBUTE = "data-scroll-goal";

const SEEN_KEY = "situation_scroll_goal_seen_";

function seenThisVisit(goal: GoalName): boolean {
  try {
    return sessionStorage.getItem(`${SEEN_KEY}${goal}`) !== null;
  } catch {
    return false;
  }
}

function markSeen(goal: GoalName) {
  try {
    sessionStorage.setItem(`${SEEN_KEY}${goal}`, "1");
  } catch {}
}

function goalOf(element: Element): GoalName | null {
  return goalName(element.getAttribute(SCROLL_GOAL_ATTRIBUTE)?.trim() ?? null);
}

export function watchScrollGoals(site: string | null): () => void {
  if (site === null) return () => {};
  if (typeof document === "undefined") return () => {};
  if (typeof IntersectionObserver === "undefined") return () => {};

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const goal = goalOf(entry.target);
        if (goal === null || seenThisVisit(goal)) continue;
        markSeen(goal);
        sendGoal(goal, site);
      }
    },
    { threshold: 0 },
  );

  const elements = document.querySelectorAll(`[${SCROLL_GOAL_ATTRIBUTE}]`);
  for (const element of elements) observer.observe(element);

  return () => observer.disconnect();
}

export function ScrollGoals({ site }: { site: string | null }) {
  useEffect(() => watchScrollGoals(site), [site]);
  return null;
}

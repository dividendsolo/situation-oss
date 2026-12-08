import type { Faq } from "@/faq/faq";
import { PLAN_PRICE } from "@/polar/plans";
import {
  DAILY_COST,
  DAILY_DESCRIPTION,
  DAILY_HOW,
  DAILY_NAME,
} from "./page-copy";

export const dailyFaq = (url: string): Faq => [
  {
    question: "Is there a daily geopolitical briefing by email?",
    answer: `Yes. ${DAILY_NAME} is at ${url}. ${DAILY_DESCRIPTION}`,
  },
  {
    question: "When does it arrive?",
    answer:
      "Every day at 7 AM Eastern, to every confirmed account. Your first sign-in turns it on, and the latest issue sent is on this page, dated the morning it went out.",
  },
  {
    question: "Where do the events come from?",
    answer: `Situation reads a hand-picked roster of X accounts and news sources and names the source of every line. ${DAILY_HOW}`,
  },
  {
    question: "What does it cost?",
    answer: `${DAILY_COST} Live access to the desk is ${PLAN_PRICE.monthly} or ${PLAN_PRICE.yearly}.`,
  },
];

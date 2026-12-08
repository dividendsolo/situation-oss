import type { Faq } from "@/faq/faq";
import { PLAN_PRICE } from "@/polar/plans";
import type { SearchPage } from "./pages";

const ON_THE_MAP =
  "Situation reads a hand-picked roster of X accounts and news sources, names the source of every line, and puts each report on the map where it happened. It shows what the sources say and does not tell you what it means.";

const SOURCES =
  "Situation reads a hand-picked roster of X accounts and news sources and names the source of every line. It shows what the sources say and does not tell you what it means.";

export const searchFaq = (page: SearchPage, url: string): Faq => [
  {
    question: `Is there a live ${page.name}?`,
    answer: `Yes. Situation's ${page.name} is at ${url}. ${page.description}`,
  },
  {
    question: "How current is it?",
    answer: `Free and with no account, this page runs one hour behind. With the free week (7 days, no card) or a plan, the desk shows the same map and the ${page.wire} live, refreshed about once a minute.`,
  },
  {
    question: "Where do the reports come from?",
    answer: page.embed ? ON_THE_MAP : SOURCES,
  },
  {
    question: "What does it cost?",
    answer: `This page is free. Live access is ${PLAN_PRICE.monthly} or ${PLAN_PRICE.yearly}.`,
  },
];

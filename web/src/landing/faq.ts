export type FaqItem = {
  question: string;
  answer: string;
};

export const LANDING_FAQ: readonly FaqItem[] = [
  {
    question: "Who runs Situation?",
    answer:
      "James builds and runs it alone, from one desk, and answers the mail himself. The changelog is the record of everything he has shipped, and every line on the wire is the headline its source filed.",
  },
  {
    question: "What is checked by a third party?",
    answer:
      "Every line names the feed or the account that filed it, with the source time and its age, so you can read the original yourself. The facts on the GodsView AI comparison name the page each one came from and the day it was read.",
  },
  {
    question: "What if I want it to stop?",
    answer:
      "Cancel any time: the monthly and yearly plans renew in Polar until you cancel them there, and the 7 free days ask for no card at all.",
  },
  {
    question: "Is this just a feed of X posts?",
    answer:
      "No. Situation pulls RSS news and a hand-picked X roster, puts each line on its situation's wire with its source and age, and shows it on the map.",
  },
  {
    question: "Why is the free map an hour behind?",
    answer:
      "The free map runs one hour behind; your email puts it live for 7 days.",
  },
];

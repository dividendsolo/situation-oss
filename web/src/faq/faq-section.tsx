import type { Faq } from "./faq";

export function FaqSection({ faq }: { faq: Faq }) {
  return (
    <section>
      <h2 className="mt-12 font-display text-2xl font-semibold text-text">
        Questions
      </h2>
      <dl className="mt-6">
        {faq.map(({ question, answer }) => (
          <div key={question} className="mt-6">
            <dt className="font-display text-lg font-semibold text-text">
              {question}
            </dt>
            <dd className="mt-2 text-base leading-relaxed text-body">
              {answer}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

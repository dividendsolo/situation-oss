import { chartSize } from "@/public-data/chart";
import type { Dataset } from "@/public-data/datasets";
import { pitchFor, pitchText } from "@/public-data/pitches";
import { toLabel } from "@/public-data/series";
import {
  altText,
  csvPath,
  embedCode,
  pitchChartUrl,
  pitchCsvUrl,
  svgPath,
} from "@/public-data/urls";
import { CopyButton } from "./copy-button";

export function DatasetBlock({
  dataset,
  origin,
}: {
  dataset: Dataset;
  origin: string;
}) {
  const code = embedCode(dataset, origin);
  const pitch = pitchFor(
    dataset.slug,
    pitchChartUrl(dataset.slug, origin),
    pitchCsvUrl(dataset.slug, origin),
  );
  const readings = toLabel(dataset);
  const size = chartSize(dataset);
  return (
    <section className="data-chart" id={dataset.slug}>
      <div className="data-side">
        <h2>{dataset.heading}</h2>
        <p className="data-about">{dataset.about}</p>
        <dl className="data-facts">
          <div>
            <dt>Window</dt>
            <dd>{dataset.window}</dd>
          </div>
          <div>
            <dt>Readings to</dt>
            <dd>{readings ?? "no readings yet"}</dd>
          </div>
          <div>
            <dt>Source</dt>
            <dd>
              <a href={dataset.sourceUrl}>{dataset.sourceName}</a>
            </dd>
          </div>
          <div>
            <dt>Rows in the CSV</dt>
            <dd>{dataset.points.length}</dd>
          </div>
        </dl>
        <p className="data-take">
          <a className="data-button" href={csvPath(dataset.slug)} download>
            Download the CSV
          </a>
          <a className="data-ghost" href={svgPath(dataset.slug)}>
            Open the image
          </a>
        </p>
      </div>
      <div className="data-main">
        {dataset.points.length === 0 ? (
          <p className="data-empty">No readings yet.</p>
        ) : (
          <figure className="data-figure">
            <img
              className="data-chart-image"
              src={svgPath(dataset.slug)}
              alt={altText(dataset, origin)}
              width={size.width}
              height={size.height}
            />
          </figure>
        )}
        <div className="data-embed">
          <h3>The embed code</h3>
          <pre className="data-code">{code}</pre>
          <CopyButton text={code} label="Copy the embed code" />
        </div>
        <details className="data-pitch">
          <summary>Send this chart to a journalist</summary>
          <p className="data-note">
            Copy it and send it yourself. Nothing here sends anything.
          </p>
          <p className="data-subject">
            <span>Subject:</span> {pitch.subject}
          </p>
          <p className="data-pitch-body">{pitch.body}</p>
          <blockquote className="data-quote">{pitch.quote}</blockquote>
          <p className="data-by">James, Situation</p>
          <CopyButton text={pitchText(pitch)} label="Copy the email" />
        </details>
      </div>
    </section>
  );
}

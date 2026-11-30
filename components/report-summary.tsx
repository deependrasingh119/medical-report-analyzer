import type { ReportRow } from "./verification-report";

export function ReportSummary({
  pageCount,
  rows,
}: {
  pageCount: number;
  rows: ReportRow[];
}) {
  const complete = rows.filter(
    (row) =>
      row.testName?.trim() &&
      row.value?.trim() &&
      row.unit?.trim() &&
      row.referenceInterval?.trim(),
  ).length;
  const incomplete = rows.length - complete;

  const cards = [
    { label: "Pages read", value: pageCount },
    { label: "Rows found", value: rows.length },
    { label: "Rows with all four fields", value: complete },
    { label: "Rows with missing fields", value: incomplete },
  ];

  return (
    <section className="report-summary" aria-labelledby="report-summary-title">
      <h2 id="report-summary-title">Report summary</h2>
      <p className="report-summary-note">
        Counts of what was transcribed from the PDF. This is not an
        interpretation of any result. Check every value against the original.
      </p>
      <dl className="report-summary-grid">
        {cards.map((card) => (
          <div key={card.label}>
            <dt>{card.label}</dt>
            <dd>{card.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

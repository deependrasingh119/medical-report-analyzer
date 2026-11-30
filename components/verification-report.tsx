"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export type ReviewDecision =
  | "unreviewed"
  | "confirmed"
  | "corrected"
  | "rejected";

export type ReportRow = {
  id: string;
  pageNumber: number;
  rawText: string; // unmodified OCR line, never edited
  testName: string | null;
  value: string | null;
  unit: string | null;
  referenceInterval: string | null;
  decision: ReviewDecision;
  // Present only when decision === "corrected"
  corrected?: {
    testName: string;
    value: string;
    unit: string;
    referenceInterval: string;
  };
};

const DECISION_LABEL: Record<ReviewDecision, string> = {
  unreviewed: "Not verified",
  confirmed: "Confirmed by reviewer",
  corrected: "Corrected by reviewer",
  rejected: "Rejected by reviewer",
};

function show(value: string | null | undefined) {
  return value && value.trim() ? value : "Not detected";
}

export function VerificationReport({ rows }: { rows: ReportRow[] }) {
  const count = (d: ReviewDecision) =>
    rows.filter((row) => row.decision === d).length;

  return (
    <section
      className="verification-report"
      aria-labelledby="verification-report-title"
    >
      <div className="verification-report-header">
        <div>
          <p className="eyebrow">TRANSCRIPTION SUMMARY</p>
          <h2 id="verification-report-title">
            Transcription verification summary
          </h2>
        </div>
        <Button
          type="button"
          variant="outline"
          className="no-print"
          onClick={() => window.print()}
        >
          <Printer size={16} aria-hidden="true" />
          Print or save as PDF
        </Button>
      </div>

      <aside className="safety-banner" role="note">
        <span className="safety-icon" aria-hidden="true">
          i
        </span>
        <p>
          <strong>
            Synthetic demo only. Machine-extracted and unverified.
          </strong>{" "}
          Check every value against the original report. This summary is not a
          diagnosis, triage, or treatment recommendation, and it is not a
          clinical verification record. Reviewer decisions exist only in this
          browser session.
        </p>
      </aside>

      <p role="status" className="verification-counts">
        {rows.length} rows · {count("confirmed")} confirmed ·{" "}
        {count("corrected")} corrected · {count("rejected")} rejected ·{" "}
        {count("unreviewed")} not verified
      </p>

      <div className="verification-table-wrap">
        <table className="verification-table">
          <caption className="visually-hidden">
            Transcribed laboratory fields with reviewer decisions
          </caption>
          <thead>
            <tr>
              <th scope="col">Page</th>
              <th scope="col">Test</th>
              <th scope="col">Value</th>
              <th scope="col">Unit</th>
              <th scope="col">Reference interval (as printed)</th>
              <th scope="col">Status</th>
              <th scope="col">Original OCR line</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const c = row.decision === "corrected" ? row.corrected : null;
              return (
                <tr
                  key={row.id}
                  className={row.decision === "rejected" ? "row-rejected" : ""}
                >
                  <td>{row.pageNumber}</td>
                  <td>{show(c?.testName ?? row.testName)}</td>
                  <td>{show(c?.value ?? row.value)}</td>
                  <td>{show(c?.unit ?? row.unit)}</td>
                  <td>{show(c?.referenceInterval ?? row.referenceInterval)}</td>
                  <td>{DECISION_LABEL[row.decision]}</td>
                  <td>
                    <code>{row.rawText}</code>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
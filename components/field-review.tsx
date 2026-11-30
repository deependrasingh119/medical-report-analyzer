"use client";

import { useState, type FormEvent } from "react";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import {
  VerificationReport,
  type ReportRow,
} from "@/components/verification-report";

type SourceBounds = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type FieldCandidate = {
  candidate_id: string;
  raw_text: string;
  test_name: string | null;
  value: string | null;
  unit: string | null;
  reference_interval: string | null;
  page_number: number;
  source_bounds: SourceBounds | null;
  source_word_bounds: SourceBounds[];
  confidence: number | null;
  status: "needs-review" | "unverified";
  reasons: string[];
};

type SourcePage = {
  page_number: number;
  preview_data_url: string;
  preview_width: number;
  preview_height: number;
};

type ReviewDecision =
  | { decision: "confirmed" }
  | {
      decision: "corrected";
      corrected: {
        test_name: string;
        value: string;
        unit: string;
        reference_interval: string;
      };
    }
  | { decision: "rejected" };

type CorrectionDraft = {
  test_name: string;
  value: string;
  unit: string;
  reference_interval: string;
};

type FieldReviewProps = {
  candidates: FieldCandidate[];
  pages: SourcePage[];
  confidenceThresholdNotice: string;
};

function initialDraft(candidate: FieldCandidate): CorrectionDraft {
  return {
    test_name: candidate.test_name ?? "",
    value: candidate.value ?? "",
    unit: candidate.unit ?? "",
    reference_interval: candidate.reference_interval ?? "",
  };
}

function reviewReason(reason: string): string {
  const messages: Record<string, string> = {
    "below-unvalidated-confidence-placeholder":
      "Below the unvalidated prototype OCR cutoff",
    "test-name-missing-or-unreadable": "Test name missing or unreadable",
    "value-missing-or-unreadable": "Value missing or unreadable",
    "unit-missing-or-unreadable": "Unit missing or unreadable",
    "reference-interval-missing-or-unreadable":
      "Reference interval missing or unreadable",
    "ambiguous-characters": "Possible OCR character ambiguity",
    "source-location-unavailable": "Source location unavailable",
    "manual-verification-required": "Manual verification required",
  };
  return messages[reason] ?? "Additional review required";
}

export function FieldReview({
  candidates,
  pages,
  confidenceThresholdNotice,
}: FieldReviewProps) {
  const [selectedCandidateId, setSelectedCandidateId] = useState(
    candidates[0]?.candidate_id ?? null,
  );
  const [decisions, setDecisions] = useState<
    Record<string, ReviewDecision>
  >({});
  const [editingCandidateId, setEditingCandidateId] = useState<string | null>(
    null,
  );
  const [drafts, setDrafts] = useState<Record<string, CorrectionDraft>>({});
  const [statusMessage, setStatusMessage] = useState("");
  const [showSummary, setShowSummary] = useState(true);

  const reportRows: ReportRow[] = candidates.map((candidate) => {
    const decision = decisions[candidate.candidate_id];

    return {
      id: candidate.candidate_id,
      pageNumber: candidate.page_number,
      rawText: candidate.raw_text,
      testName: candidate.test_name,
      value: candidate.value,
      unit: candidate.unit,
      referenceInterval: candidate.reference_interval,
      decision: decision?.decision ?? "unreviewed",
      ...(decision?.decision === "corrected"
        ? {
            corrected: {
              testName: decision.corrected.test_name,
              value: decision.corrected.value,
              unit: decision.corrected.unit,
              referenceInterval: decision.corrected.reference_interval,
            },
          }
        : {}),
    };
  });

  const selectedCandidate =
    candidates.find(
      (candidate) => candidate.candidate_id === selectedCandidateId,
    ) ?? null;
  const selectedPage =
    pages.find((page) => page.page_number === selectedCandidate?.page_number) ??
    null;

  function showSource(candidate: FieldCandidate) {
    setSelectedCandidateId(candidate.candidate_id);
    setStatusMessage(
      candidate.source_bounds
        ? `Showing source page ${candidate.page_number} for ${candidate.test_name ?? "candidate"}.`
        : `Source page ${candidate.page_number} selected. Location unavailable for this candidate.`,
    );
  }

  function startCorrection(candidate: FieldCandidate) {
    setSelectedCandidateId(candidate.candidate_id);
    setDrafts((current) => ({
      ...current,
      [candidate.candidate_id]:
        current[candidate.candidate_id] ?? initialDraft(candidate),
    }));
    setEditingCandidateId(candidate.candidate_id);
    setStatusMessage(`Correcting candidate on page ${candidate.page_number}.`);
  }

  function updateDraft(
    candidateId: string,
    field: keyof CorrectionDraft,
    value: string,
  ) {
    setDrafts((current) => ({
      ...current,
      [candidateId]: {
        ...current[candidateId],
        [field]: value,
      },
    }));
  }

  function saveCorrection(
    event: FormEvent<HTMLFormElement>,
    candidate: FieldCandidate,
  ) {
    event.preventDefault();
    const corrected = drafts[candidate.candidate_id];
    if (!corrected) {
      return;
    }

    setDecisions((current) => ({
      ...current,
      [candidate.candidate_id]: { decision: "corrected", corrected },
    }));
    setEditingCandidateId(null);
    setStatusMessage(
      `Correction saved in this page only for candidate on page ${candidate.page_number}. The original OCR line is unchanged.`,
    );
  }

  function recordDecision(
    candidate: FieldCandidate,
    decision: ReviewDecision,
  ) {
    setDecisions((current) => ({
      ...current,
      [candidate.candidate_id]: decision,
    }));
    setEditingCandidateId(null);
    const label =
      decision.decision === "confirmed"
        ? "marked confirmed locally"
        : "rejected locally";
    setStatusMessage(
      `Candidate on page ${candidate.page_number} ${label}. The original OCR line is unchanged.`,
    );
  }

  return (
    <section
      className="field-review"
      aria-labelledby="field-review-title"
    >
      <h2 id="field-review-title">Field candidates · unverified</h2>
      <aside className="field-review-notice" role="note">
        <strong>Machine-extracted, unverified. Check every item against the original.</strong>
        <p>{confidenceThresholdNotice}</p>
        <p>
          Candidate rows are rule-based text grouping only. No normal/abnormal
          flags or clinical interpretations are calculated.
        </p>
      </aside>

      <p className="field-review-status" role="status" aria-live="polite">
        {statusMessage}
      </p>

      {candidates.length === 0 ? (
        <p className="field-review-empty">
          No field candidates were found. Review the OCR transcription and
          original pages manually.
        </p>
      ) : (
        <div className="field-review-grid">
          <div className="field-candidate-list">
            {candidates.map((candidate, index) => {
              const decision = decisions[candidate.candidate_id];
              const draft = drafts[candidate.candidate_id];
              const isEditing =
                editingCandidateId === candidate.candidate_id;

              return (
                <article
                  className="field-candidate"
                  key={candidate.candidate_id}
                  aria-labelledby={`candidate-${candidate.candidate_id}`}
                >
                  <div className="field-candidate-heading">
                    <h3 id={`candidate-${candidate.candidate_id}`}>
                      Candidate {index + 1}
                    </h3>
                    <span
                      className={`field-candidate-status ${
                        decision ? `is-${decision.decision}` : `is-${candidate.status}`
                      }`}
                    >
                      {decision
                        ? decision.decision === "corrected"
                          ? "Corrected locally"
                          : decision.decision === "confirmed"
                            ? "Confirmed locally"
                            : "Rejected locally"
                        : candidate.status === "needs-review"
                          ? "Needs review"
                          : "Unverified"}
                    </span>
                  </div>

                  <dl className="field-candidate-values">
                    <div>
                      <dt>Test name</dt>
                      <dd>{candidate.test_name ?? "Not extracted"}</dd>
                    </div>
                    <div>
                      <dt>Value</dt>
                      <dd>{candidate.value ?? "Not extracted"}</dd>
                    </div>
                    <div>
                      <dt>Unit</dt>
                      <dd>{candidate.unit ?? "Not extracted"}</dd>
                    </div>
                    <div>
                      <dt>Reference interval</dt>
                      <dd>
                        {candidate.reference_interval ?? "Not extracted"}
                      </dd>
                    </div>
                  </dl>

                  {decision?.decision === "corrected" && (
                    <dl className="field-candidate-correction">
                      <div>
                        <dt>Locally corrected test name</dt>
                        <dd>{decision.corrected.test_name || "Not provided"}</dd>
                      </div>
                      <div>
                        <dt>Locally corrected value</dt>
                        <dd>{decision.corrected.value || "Not provided"}</dd>
                      </div>
                      <div>
                        <dt>Locally corrected unit</dt>
                        <dd>{decision.corrected.unit || "Not provided"}</dd>
                      </div>
                      <div>
                        <dt>Locally corrected reference interval</dt>
                        <dd>
                          {decision.corrected.reference_interval || "Not provided"}
                        </dd>
                      </div>
                    </dl>
                  )}

                  <p className="field-candidate-raw">
                    <strong>Original OCR line (unchanged):</strong>{" "}
                    <span>{candidate.raw_text}</span>
                  </p>

                  {candidate.source_bounds ? (
                    <p className="field-candidate-location">
                      Source page {candidate.page_number}; source location
                      available.
                    </p>
                  ) : (
                    <p className="field-candidate-location">
                      Source page {candidate.page_number}; location unavailable.
                    </p>
                  )}

                  {candidate.reasons.length > 0 && (
                    <ul className="field-candidate-reasons">
                      {candidate.reasons.map((reason) => (
                        <li key={reason}>{reviewReason(reason)}</li>
                      ))}
                    </ul>
                  )}

                  <div className="field-candidate-actions">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      aria-pressed={
                        selectedCandidateId === candidate.candidate_id
                      }
                      onClick={() => showSource(candidate)}
                    >
                      Show source page {candidate.page_number}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() =>
                        recordDecision(candidate, { decision: "confirmed" })
                      }
                    >
                      Confirm locally
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => startCorrection(candidate)}
                    >
                      Correct
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        recordDecision(candidate, { decision: "rejected" })
                      }
                    >
                      Reject
                    </Button>
                  </div>

                  {isEditing && draft && (
                    <form
                      className="field-correction-form"
                      onSubmit={(event) => saveCorrection(event, candidate)}
                      aria-label={`Correct candidate ${index + 1}`}
                    >
                      <label>
                        Test name
                        <input
                          value={draft.test_name}
                          onChange={(event) =>
                            updateDraft(
                              candidate.candidate_id,
                              "test_name",
                              event.currentTarget.value,
                            )
                          }
                        />
                      </label>
                      <label>
                        Value
                        <input
                          value={draft.value}
                          onChange={(event) =>
                            updateDraft(
                              candidate.candidate_id,
                              "value",
                              event.currentTarget.value,
                            )
                          }
                        />
                      </label>
                      <label>
                        Unit
                        <input
                          value={draft.unit}
                          onChange={(event) =>
                            updateDraft(
                              candidate.candidate_id,
                              "unit",
                              event.currentTarget.value,
                            )
                          }
                        />
                      </label>
                      <label>
                        Reference interval
                        <input
                          value={draft.reference_interval}
                          onChange={(event) =>
                            updateDraft(
                              candidate.candidate_id,
                              "reference_interval",
                              event.currentTarget.value,
                            )
                          }
                        />
                      </label>
                      <div className="field-candidate-actions">
                        <Button type="submit" size="sm">
                          Save correction locally
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setEditingCandidateId(null);
                            setStatusMessage("Correction cancelled.");
                          }}
                        >
                          Cancel
                        </Button>
                      </div>
                    </form>
                  )}
                </article>
              );
            })}
          </div>

          <section
            className="field-source-panel"
            aria-labelledby="field-source-title"
          >
            <h3 id="field-source-title">Source document</h3>
            {selectedCandidate && selectedPage ? (
              <>
                <p>
                  Page {selectedPage.page_number}
                  {selectedCandidate.source_bounds
                    ? " · selected candidate location highlighted"
                    : " · candidate location unavailable"}
                </p>
                <div className="field-source-image">
                  <Image
                    src={selectedPage.preview_data_url}
                    alt={`Original synthetic report, page ${selectedPage.page_number}`}
                    width={selectedPage.preview_width}
                    height={selectedPage.preview_height}
                    unoptimized
                  />
                  {selectedCandidate.source_word_bounds.map(
                    (wordBounds, index) => (
                      <span
                        key={`${selectedCandidate.candidate_id}-source-word-${index}`}
                        className="field-source-highlight"
                        style={{
                          left: `${wordBounds.x * 100}%`,
                          top: `${wordBounds.y * 100}%`,
                          width: `${wordBounds.width * 100}%`,
                          height: `${wordBounds.height * 100}%`,
                        }}
                        aria-hidden="true"
                      />
                    ),
                  )}
                  {selectedCandidate.source_bounds &&
                    selectedCandidate.source_word_bounds.length === 0 && (
                      <span
                        className="field-source-highlight"
                        style={{
                          left: `${selectedCandidate.source_bounds.x * 100}%`,
                          top: `${selectedCandidate.source_bounds.y * 100}%`,
                          width: `${selectedCandidate.source_bounds.width * 100}%`,
                          height: `${selectedCandidate.source_bounds.height * 100}%`,
                        }}
                        aria-hidden="true"
                      />
                    )}
                </div>
                <p className="field-source-raw">
                  Original OCR line: {selectedCandidate.raw_text}
                </p>
              </>
            ) : (
              <p>
                Select a field candidate to view its source page. If no source
                preview is available, location is unavailable.
              </p>
            )}
          </section>
        </div>
      )}

      {candidates.length > 0 && (
        <div className="field-review-summary-actions">
          <Button
            type="button"
            variant="outline"
            onClick={() => setShowSummary((current) => !current)}
          >
            {showSummary
              ? "Hide verification summary"
              : "Show verification summary"}
          </Button>
        </div>
      )}
      {showSummary && <VerificationReport rows={reportRows} />}
    </section>
  );
}

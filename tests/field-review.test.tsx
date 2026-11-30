import { fireEvent, render, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";
import {
  FieldReview,
  type FieldCandidate,
} from "../components/field-review";

const candidates: FieldCandidate[] = [
  {
    candidate_id: "page-1-line-1",
    raw_text: "Hemoglobin 13.4 g/dL 12.0-16.0",
    test_name: "Hemoglobin",
    value: "13.4",
    unit: "g/dL",
    reference_interval: "12.0-16.0",
    page_number: 1,
    source_bounds: { x: 0.1, y: 0.2, width: 0.4, height: 0.04 },
    source_word_bounds: [
      { x: 0.1, y: 0.2, width: 0.2, height: 0.04 },
      { x: 0.31, y: 0.2, width: 0.19, height: 0.04 },
    ],
    confidence: 96,
    status: "unverified",
    reasons: ["manual-verification-required"],
  },
  {
    candidate_id: "page-2-line-1",
    raw_text: "Glucose 5.2 mmol/L 3.9-5.5",
    test_name: "Glucose",
    value: "5.2",
    unit: "mmol/L",
    reference_interval: "3.9-5.5",
    page_number: 2,
    source_bounds: null,
    source_word_bounds: [],
    confidence: 72,
    status: "needs-review",
    reasons: [
      "below-unvalidated-confidence-placeholder",
      "source-location-unavailable",
    ],
  },
  {
    candidate_id: "page-1-line-2",
    raw_text: "Creatinine 0.9 mg/dL 0.6-1.2",
    test_name: "Creatinine",
    value: "0.9",
    unit: "mg/dL",
    reference_interval: "0.6-1.2",
    page_number: 1,
    source_bounds: { x: 0.2, y: 0.5, width: 0.4, height: 0.04 },
    source_word_bounds: [
      { x: 0.2, y: 0.5, width: 0.4, height: 0.04 },
    ],
    confidence: 93,
    status: "unverified",
    reasons: ["manual-verification-required"],
  },
];

const pages = [
  {
    page_number: 1,
    preview_data_url: "data:image/jpeg;base64,cGFnZTE=",
    preview_width: 612,
    preview_height: 792,
  },
  {
    page_number: 2,
    preview_data_url: "data:image/jpeg;base64,cGFnZTI=",
    preview_width: 612,
    preview_height: 792,
  },
];

const thresholdNotice =
  "The 80% OCR cutoff is an unvalidated prototype placeholder, not a clinical threshold.";

function renderReview() {
  return render(
    <FieldReview
      candidates={candidates}
      pages={pages}
      confidenceThresholdNotice={thresholdNotice}
    />,
  );
}

describe("field review", () => {
  it("links candidates to their source page and shows unavailable locations", () => {
    renderReview();

    expect(
      screen.getByText("Machine-extracted, unverified. Check every item against the original."),
    ).toBeInTheDocument();
    expect(screen.getByText(/unvalidated prototype placeholder/i)).toBeInTheDocument();
    expect(screen.getByText("Needs review")).toBeInTheDocument();
    expect(
      screen.getByText("Source page 2; location unavailable."),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show source page 2" }));

    expect(
      screen.getByRole("img", { name: "Original synthetic report, page 2" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Page 2 · candidate location unavailable"),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getAllByRole("button", { name: "Show source page 1" })[0],
    );
    expect(document.querySelector(".field-source-highlight")).toHaveStyle({
      left: "10%",
      top: "20%",
      width: "20%",
      height: "4%",
    });
    expect(document.querySelectorAll(".field-source-highlight")).toHaveLength(2);
  });

  it("keeps corrections in component state and never changes the OCR line", () => {
    renderReview();

    const row = screen
      .getByRole("heading", { name: "Candidate 1" })
      .closest("article");
    expect(row).not.toBeNull();
    if (!row) {
      return;
    }

    const original = candidates[0].raw_text;
    fireEvent.click(within(row).getByRole("button", { name: "Correct" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Value" }), {
      target: { value: "13.8" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Save correction locally" }),
    );

    expect(screen.getByText("Locally corrected value").parentElement).toHaveTextContent(
      "13.8",
    );
    expect(within(row).getByText(original)).toBeInTheDocument();
    expect(candidates[0].raw_text).toBe(original);
    expect(
      screen.getByText(/Correction saved in this page only/i),
    ).toHaveTextContent("The original OCR line is unchanged.");
  });

  it("records confirm and reject decisions only in local review state", () => {
    renderReview();

    const firstRow = screen
      .getByRole("heading", { name: "Candidate 1" })
      .closest("article");
    const thirdRow = screen
      .getByRole("heading", { name: "Candidate 3" })
      .closest("article");
    expect(firstRow).not.toBeNull();
    expect(thirdRow).not.toBeNull();
    if (!firstRow || !thirdRow) {
      return;
    }

    fireEvent.click(
      within(firstRow).getByRole("button", { name: "Confirm locally" }),
    );
    fireEvent.click(
      within(thirdRow).getByRole("button", { name: "Reject" }),
    );

    expect(within(firstRow).getByText("Confirmed locally")).toBeInTheDocument();
    expect(within(thirdRow).getByText("Rejected locally")).toBeInTheDocument();
    expect(candidates[0].status).toBe("unverified");
    expect(candidates[2].status).toBe("unverified");
  });

  it("shows a live summary from current decisions without changing OCR candidates", () => {
    renderReview();

    expect(
      screen.getByRole("heading", {
        name: "Transcription verification summary",
      }),
    ).toBeInTheDocument();

    const firstRow = screen
      .getByRole("heading", { name: "Candidate 1" })
      .closest("article");
    const secondRow = screen
      .getByRole("heading", { name: "Candidate 2" })
      .closest("article");
    const thirdRow = screen
      .getByRole("heading", { name: "Candidate 3" })
      .closest("article");
    expect(firstRow).not.toBeNull();
    expect(secondRow).not.toBeNull();
    expect(thirdRow).not.toBeNull();
    if (!firstRow || !secondRow || !thirdRow) {
      return;
    }

    fireEvent.click(
      within(firstRow).getByRole("button", { name: "Confirm locally" }),
    );
    fireEvent.click(within(secondRow).getByRole("button", { name: "Correct" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Value" }), {
      target: { value: "5.4" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Save correction locally" }),
    );
    fireEvent.click(within(thirdRow).getByRole("button", { name: "Reject" }));

    const report = screen.getByRole("table", {
      name: "Transcribed laboratory fields with reviewer decisions",
    });
    expect(
      screen.getByRole("heading", {
        name: "Transcription verification summary",
      }),
    ).toBeInTheDocument();
    expect(within(report).getByText("Confirmed by reviewer")).toBeInTheDocument();
    expect(within(report).getByText("Corrected by reviewer")).toBeInTheDocument();
    expect(within(report).getByText("Rejected by reviewer")).toBeInTheDocument();
    expect(within(report).getByText("5.4")).toBeInTheDocument();
    expect(
      within(report).getByText("Glucose 5.2 mmol/L 3.9-5.5"),
    ).toBeInTheDocument();
    expect(candidates[1].value).toBe("5.2");
    expect(candidates[1].raw_text).toBe("Glucose 5.2 mmol/L 3.9-5.5");
  });

  it("has no automated WCAG structural violations", async () => {
    const { container } = renderReview();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);

    const results = await axe.run(container, {
      rules: { "color-contrast": { enabled: false } },
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
      },
    });

    expect(results.violations.map(({ id }) => id)).toEqual([]);
  });
});

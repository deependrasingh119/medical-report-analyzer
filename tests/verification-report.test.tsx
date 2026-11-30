import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { VerificationReport, type ReportRow } from "../components/verification-report";

const rows: ReportRow[] = [
  { id: "1", pageNumber: 1, rawText: "Hemoglobin 13.4 g/dL 12.0-16.0",
    testName: "Hemoglobin", value: "13.4", unit: "g/dL",
    referenceInterval: "12.0-16.0", decision: "confirmed" },
  { id: "2", pageNumber: 1, rawText: "WBC 7O00",
    testName: "WBC", value: "7O00", unit: null,
    referenceInterval: null, decision: "corrected",
    corrected: { testName: "WBC", value: "7000", unit: "/uL", referenceInterval: "" } },
  { id: "3", pageNumber: 2, rawText: "garbled ???",
    testName: null, value: null, unit: null,
    referenceInterval: null, decision: "unreviewed" },
];

describe("VerificationReport", () => {
  it("shows the unverified banner and decision counts", () => {
    render(<VerificationReport rows={rows} />);
    expect(screen.getByRole("note")).toHaveTextContent(/unverified/i);
    expect(screen.getByRole("status")).toHaveTextContent(
      "3 rows · 1 confirmed · 1 corrected · 0 rejected · 1 not verified",
    );
  });

  it("uses the corrected value but keeps the original OCR line", () => {
    render(<VerificationReport rows={rows} />);
    expect(screen.getByText("7000")).toBeInTheDocument();
    expect(screen.getByText("WBC 7O00")).toBeInTheDocument();
  });

  it("never invents missing fields", () => {
    render(<VerificationReport rows={rows} />);
    expect(screen.getAllByText("Not detected").length).toBeGreaterThan(0);
    expect(screen.getByText("Not verified")).toBeInTheDocument();
  });
});
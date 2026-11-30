import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { ReportSummary } from "../components/report-summary";
import type { ReportRow } from "../components/verification-report";

const base = {
  pageNumber: 1,
  rawText: "x",
  decision: "unreviewed" as const,
};
const rows: ReportRow[] = [
  {
    ...base,
    id: "1",
    testName: "Hb",
    value: "13",
    unit: "g/dL",
    referenceInterval: "12-16",
  },
  {
    ...base,
    id: "2",
    testName: "WBC",
    value: "7000",
    unit: null,
    referenceInterval: null,
  },
];

it("counts complete and incomplete rows without interpreting values", () => {
  render(<ReportSummary pageCount={1} rows={rows} />);

  expect(screen.getByText("Rows found").nextSibling).toHaveTextContent("2");
  expect(
    screen.getByText("Rows with all four fields").nextSibling,
  ).toHaveTextContent("1");
  expect(
    screen.queryByText(/abnormal|normal|high|low/i),
  ).not.toBeInTheDocument();
});

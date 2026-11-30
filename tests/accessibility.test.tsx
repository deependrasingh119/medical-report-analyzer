import { render, screen } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "../components/app-shell";
import { ClinicianDashboard } from "../components/clinician-dashboard";
import { PatientPreparation } from "../components/patient-preparation";

const syntheticExplanation = {
  mode: "synthetic-demo",
  fixture_id: "synthetic-blood-count-01",
  title: "Illustrative blood-count example",
  illustrative_only: true,
  clinician_review_required: true,
  summary: "A fixed fictional example for a clinician conversation.",
  highlights: [
    {
      label: "Hemoglobin",
      synthetic_value: "13.4 g/dL",
      example_reference_interval: "12.0–16.0 g/dL",
      note: "Laboratory intervals and individual context can vary.",
    },
  ],
  discussion_questions: ["Which results should I discuss with a clinician?"],
  safety_notice: "Synthetic demo only; clinician review required.",
};

const syntheticCases = {
  mode: "synthetic-demo",
  data_label: "fictional synthetic cases",
  read_only: true,
  cases: [
    {
      case_id: "synthetic-case-001",
      title: "Example visit-preparation summary A",
      data_label: "fictional synthetic case",
      prepared_summary: "A fictional demo patient prepared a discussion summary.",
      prepared_questions: ["Which details should we review together?"],
      clinician_review_context: true,
    },
  ],
};

function response(payload: unknown) {
  return {
    ok: true,
    status: 200,
    json: vi.fn().mockResolvedValue(payload),
  } as unknown as Response;
}

async function expectNoA11yViolations(container: HTMLElement) {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);

  const results = await axe.run(container, {
    rules: {
      "color-contrast": { enabled: false },
    },
    runOnly: {
      type: "tag",
      values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
    },
  });

  expect(results.violations.map(({ id, impact }) => ({ id, impact }))).toEqual(
    [],
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("WCAG accessibility checks", () => {
  it("finds no structural WCAG violations on the patient preparation screen", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(response(syntheticExplanation)),
    );
    const { container } = render(
      <AppShell activeView="reports">
        <PatientPreparation />
      </AppShell>,
    );

    expect(
      await screen.findByRole("heading", {
        name: "Illustrative blood-count example",
      }),
    ).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it("finds no structural WCAG violations on the clinician case review screen", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(response(syntheticCases))
        .mockResolvedValueOnce(
          response({
            mode: "synthetic-demo",
            read_only: true,
            case: syntheticCases.cases[0],
            safety_notice: "Synthetic demo only; clinician review required.",
          }),
        ),
    );
    const { container } = render(
      <AppShell activeView="clinicians">
        <ClinicianDashboard />
      </AppShell>,
    );

    expect(
      await screen.findByRole("heading", {
        name: "Example visit-preparation summary A",
      }),
    ).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });
});

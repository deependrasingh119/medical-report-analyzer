# t12 — Final Validation Evidence

## Result

The final synthetic-demo validation plan completed with 9 assertions passed, 0 failed, and 0 skipped.

## Commands and Results

- `npm test` — 12 tests passed across 4 files.
- `npm run lint` — passed.
- `npm run typecheck` — passed.
- `npm run build` — passed; Next.js generated the `/`, `/clinicians`, and `/reports` routes.
- `npm audit` — 0 vulnerabilities.
- `.\.venv\Scripts\python.exe -m pytest` — 18 tests passed.
- `.\.venv\Scripts\python.exe -m pip_audit` — no known vulnerabilities after updating pip and setuptools in the local virtual environment.
- `.\.venv\Scripts\python.exe -m pip check` — no broken requirements.
- Runtime plan (`.tsupgrader/runtime-validation/eval-plan.json`) — 9/9 assertions passed, including type-check, lint, frontend tests, dependency audits, backend tests, and live health/explanation route probes.

The runtime plan used HTTP probes for the route checks. It did not perform a recorded Playwright end-to-end run.

## Accessibility and Responsive Checks

- axe-core tests passed for the patient-preparation and clinician case-review screens using WCAG A/AA rule tags through WCAG 2.2 AA.
- Color-contrast checking was excluded because jsdom does not implement canvas; the test does not establish WCAG conformance.
- Manual integrated-browser checks covered 390px, 768px, and 1440px viewports, question selection, and keyboard focus. No horizontal overflow was observed.
- A browser-based accessibility/contrast audit and formal WCAG conformance assessment remain outstanding.

## Scope

All test content and live API examples are fixed synthetic fixtures. Validation did not submit, process, or store real reports or personal health information.

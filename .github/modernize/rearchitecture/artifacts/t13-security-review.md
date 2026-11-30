# t13 — Synthetic Demo Security and Privacy Review

## Scope and Outcome

Reviewed the CareLens synthetic demo's request surfaces, data handling, role boundary, CORS configuration, frontend API usage, and dependency posture. No exploitable vulnerability was identified within this fixed-fixture, local-demo scope. This review is not a penetration test, privacy certification, clinical validation, or production-readiness approval.

## Verified Boundaries

- Neither the retained static preview nor the Next.js demo has a report file picker, report text entry, or patient identifier input; the API has no route accepting report content.
- The explanation API returns a fixed source-code fixture. Clinician list/detail APIs return fixed synthetic cases and only resolve IDs in the predefined fixture map.
- API operations are read-only GETs; POST to the health route returns 405. No application database, persistence, external AI/provider, or production identity integration is configured.
- The frontend sends bodyless GET requests. Patient question selection is held in page state; no local/session storage or report data persistence was found. The static preview's former file picker was removed because it inspected real file metadata (name, type, and size).
- CORS is limited to the two local development origins and does not allow credentials. It is not an authentication boundary.
- The `X-Demo-Role: clinician` value is client-supplied and forgeable. It is suitable only for synthetic demo routing and must not protect real patient data.
- The app does not intentionally log report contents; no report content can be submitted through the current application surface.
- `npm audit` reported zero vulnerabilities. `pip-audit` reported no known vulnerabilities after updating pip and setuptools in the local `.venv`; `pip check` was clean.

## Residual Risks and Required Gates

- Do not deploy this demo for real patient or clinician data. The role header is not authentication or authorization for sensitive information.
- Before any real-data capability, require an approved identity provider and server-enforced authorization, privacy/security threat modeling, consent and retention/deletion controls, secure storage and transport, logging review, and jurisdiction-specific legal/regulatory review.
- Any AI-assisted interpretation requires separate data-governance, clinical-safety, and validation approval. The current app does not diagnose, triage, or recommend treatment.
- Browser-based accessibility and color-contrast validation remain pending; jsdom tests are not evidence of WCAG conformance.

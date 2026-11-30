# CareLens project direction

This document describes what is in the repository today, how to run it, and
which parts are plans rather than implemented features. It is an engineering
and project guide, not a clinical, security, legal, or regulatory approval.

## Project summary

CareLens is a medical-report literacy and clinician-workflow prototype. The
current experience contains:

- A static HTML/CSS/JavaScript preview.
- A Next.js frontend with an overview, patient-preparation screen, and clinician
  demo screen.
- A FastAPI backend that serves fixed synthetic examples and read-only
  synthetic clinician cases.
- A local demo account screen backed by SQLite, with scrypt password hashes
  and short-lived HTTP-only session cookies. It is not production
  authentication; the profile/settings/history dashboard is static and does
  not store reports.
- An opt-in local upload demo for fictional laboratory PDFs. It reads embedded
  PDF text when at least 20 words are available, otherwise uses local
  Tesseract, then displays an unverified summary, source pages, and
  deterministic rule-based field candidates for review.

The OCR experiment is intended only for local development and fictional
documents. It is not a real-patient service or a clinically validated product.
The rule-based candidate parser and local review interactions are only
partially prototyped and have not been clinically validated. The 80% cutoff is
an unvalidated review cue, not a medical threshold. Confirm/correct/reject
actions exist only in current React state and do not persist or create a
clinical verification record.

## Current status: local synthetic-data demo

The repository does **not** currently provide:

- Production-ready authentication or authorization. The local demo account
  uses a local SQLite database, password hashing, and a loopback-only session
  cookie, but is not a production security boundary. The clinician
  `X-Demo-Role` header is also only a demo boundary.
- Persistent report storage, report sharing, or saved profile/history data.
- AI-generated explanations or an OpenAI integration.
- Clinically validated field extraction. The current candidate parser and its
  confidence cutoff are unvalidated development placeholders.
- Clinical validation, an assigned clinical reviewer, regulatory approval, or
  privacy/security approval for real health data.
- A supported production deployment or operational support process.

Use synthetic documents and fictional examples only. The local upload flow
does not authorize real reports or patient information. Do not upload real
reports, personal health information, API keys, or production credentials.
Extracted text can contain mistakes and must not be used to make clinical
decisions.

The local OCR route is disabled unless `CARELEN_ENABLE_LOCAL_SYNTHETIC_OCR=1`
is set for the backend process. It also rejects requests that do not originate
from a loopback address. These development restrictions do not turn the
prototype into a production security boundary.

## Languages and frameworks

| Area | Language / technology | What it does here |
|---|---|---|
| Modern frontend | TypeScript and TSX | Next.js routes and React UI components |
| Frontend framework | Next.js 15.5.28 with React 19.2.9 | Application routing, page rendering, and interactive components |
| Styling | CSS, Tailwind CSS 3.4.19, PostCSS, Autoprefixer | Design system, responsive layout, and utility styling |
| Static preview | HTML, CSS, JavaScript | Retained no-build informational UI in `index.html` |
| Backend | Python | API routes and OCR request processing |
| API framework | FastAPI 0.162.0 with Pydantic models | HTTP endpoints, validation, and response schemas |
| PDF processing | PyMuPDF 1.26.7 | Read PDF pages and render OCR/source previews |
| OCR engine | PyMuPDF text layer; Tesseract 5.x with English data as fallback | Local text extraction for synthetic PDFs; Tesseract is used when a page has fewer than 20 embedded words and is installed separately from Python packages |

The `package.json` and Python requirements files are the dependency manifests.
The exact frontend package versions are pinned in `package.json`; backend
dependencies are pinned in `backend/requirements.txt` and
`backend/requirements-dev.txt`.

## Frontend dependencies

### Runtime dependencies

| Package | Purpose |
|---|---|
| `next` | Next.js application framework |
| `react`, `react-dom` | UI rendering and client components |
| `lucide-react` | UI icons |
| `@radix-ui/react-slot` | Composable UI primitive used by the button component |
| `class-variance-authority` | Variant-based component class composition |
| `clsx`, `tailwind-merge` | Conditional and conflict-aware CSS class composition |

### Development and quality dependencies

| Package(s) | Purpose |
|---|---|
| `typescript`, `@types/node`, `@types/react`, `@types/react-dom` | TypeScript compiler and type definitions |
| `eslint`, `eslint-config-next`, `@eslint/eslintrc` | Linting |
| `vitest`, `@vitejs/plugin-react`, `jsdom` | Frontend test runner, React transform, and DOM test environment |
| `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom` | Component interaction and DOM assertions |
| `axe-core` | Automated accessibility checks |
| `tailwindcss`, `postcss`, `autoprefixer` | CSS processing |

`package-lock.json` records the installed frontend dependency tree. Install
with `npm ci` to use the lockfile.

## Backend dependencies

### Runtime (`backend/requirements.txt`)

| Package | Purpose |
|---|---|
| `fastapi` | HTTP API framework |
| `uvicorn` | Local ASGI server |
| `python-multipart` | Multipart PDF upload parsing |
| `PyMuPDF` | PDF reading and page rendering |

### Development/test (`backend/requirements-dev.txt`)

| Package | Purpose |
|---|---|
| `httpx` | HTTP client for API tests |
| `pytest` | Python test runner |

The development requirements include the runtime requirements. Tesseract is an
operating-system executable and is installed separately; it is not installed
by pip.

## Application structure

```text
app/                         Next.js App Router pages and global CSS
  page.tsx                   Overview
  reports/page.tsx           Patient-preparation demo
  clinicians/page.tsx        Clinician example dashboard
  clinicians/extract/page.tsx Local synthetic PDF upload and report summary
components/                  Shared application and UI components
  app-shell.tsx              Navigation, layout, and synthetic-demo notice
  patient-preparation.tsx    Fixed example and question-selection workflow
  clinician-dashboard.tsx    Read-only synthetic case workflow
  local-ocr-extraction.tsx   Local PDF upload and OCR review UI
  field-review.tsx           Candidate source review and browser-only decisions
backend/app/                 FastAPI application
  main.py                    App setup, CORS, and router registration
  auth.py                    Loopback-only local demo accounts and sessions
  explanations.py            Fixed synthetic explanation endpoint
  clinician_cases.py         Fixed read-only synthetic case endpoints
  extraction.py              Deterministic field-candidate parser (unvalidated)
  ocr.py                     Opt-in local OCR endpoint and response contract
tools/
  generate_sample_report.py  Generate digital and scanned synthetic PDFs
sample_lab_report*.pdf       Generated fictional examples for local demos
backend/tests/               Python API and OCR tests
tests/                       Frontend component and accessibility tests
index.html                   Separate static UI preview
app.js, styles.css           Static preview behavior and styling
docs/                        Requirements and local OCR setup notes
```

## Frontend pages

| Route | Purpose | Current behavior |
|---|---|---|
| `/` | Overview | Explains the synthetic demo and links to the demo workflows |
| `/reports` | Patient preparation | Loads one fixed synthetic example and lets the user select fixed discussion questions; choices are only held in page state |
| `/clinicians` | Clinician demo | Loads fixed synthetic cases through the demo API |
| `/clinicians/extract` | Local PDF upload and field review | Uploads a fictional PDF to the local backend, shows counts, extracted text and source previews, and offers unverified rule-based candidates with browser-only confirm/correct/reject actions and a printable summary |

The separate `index.html` preview is not the Next.js application. It has no
backend connection or report-file processing.

## Backend API

The FastAPI application is defined in `backend/app/main.py`. Its current routes
are:

| Method and route | Purpose |
|---|---|
| `GET /api/v1/health` | Return synthetic demo API status |
| `POST /api/v1/auth/register` | Create a local demo account and session |
| `POST /api/v1/auth/login` | Start a local demo account session |
| `GET /api/v1/auth/me` | Return the current local demo account |
| `POST /api/v1/auth/logout` | End the current local demo account session |
| `GET /api/v1/demo/explanation` | Return a fixed source-code explanation fixture |
| `GET /api/v1/demo/clinician/cases` | Return fixed clinician demo cases; requires the demo-only `X-Demo-Role: clinician` header |
| `GET /api/v1/demo/clinician/cases/{case_id}` | Return one fixed case; also requires the demo-only header |
| `POST /api/v1/demo/ocr` | Extract embedded PDF text or use local Tesseract fallback for a temporary PDF when explicitly enabled and requested over loopback |

The upload requires a PDF and explicit confirmation that it is fictional and
contains no personal data. The current development limits are 10 MB, 20 pages,
English OCR, and bounded page rendering. Pages with at least 20 embedded words
use the PDF text layer; shorter or image-only pages use local Tesseract. The
API returns page text, source positions, rendered page previews, and parsed
field candidates. Missing Tesseract confidence on embedded text does not by
itself mark a row as needing review. The 80% OCR cutoff remains an unvalidated
placeholder and is not a clinical confidence measure.

The upload screen shows page, extracted-row, complete-row, and missing-field
counts, followed by source pages and field candidates. A printable
transcription table is visible by default. The field-review screen shows the
unmodified raw text, candidate fields, review reasons, and original source
page. Source word boxes are highlighted when supplied; otherwise the UI says
location is unavailable. The user can confirm, correct, or reject candidates
in React state. These actions are not authenticated, stored, or sent anywhere.
They are prototype interactions, not clinician verification.

The OCR route writes the uploaded PDF to a temporary directory for processing;
that directory is removed when processing ends. The route has no database or object-storage integration and does not call
OpenAI. Field candidates are deterministic text parsing only; the application
does not compute normal/abnormal flags or clinical interpretations or provide
medical advice.

The local account database is created at `.local/carelens-auth.sqlite3` and is
ignored by Git. Passwords are stored as salted scrypt hashes, not plaintext;
the browser receives an HTTP-only session cookie scoped to the local auth API.
This is a convenience for a single-computer demo, not production authentication.
Use a unique demo password and fictional profile information only. The profile
dashboard does not save addresses, settings, or report history.

## Run locally on Windows

### 1. Install frontend dependencies

From the repository root:

```powershell
npm ci
```

### 2. Install backend dependencies

If the repository virtual environment does not exist yet:

```powershell
py -m venv .venv
```

Install the runtime and test dependencies:

```powershell
.\.venv\Scripts\python.exe -m pip install -r backend\requirements-dev.txt
```

### 3. Install and configure Tesseract

Install Tesseract for Windows, for example:

```powershell
winget install --id UB-Mannheim.TesseractOCR --exact --source winget
```

For the default installation location, add it to the current PowerShell
session's `PATH`:

```powershell
$env:PATH = "C:\Program Files\Tesseract-OCR;$env:PATH"
tesseract --version
```

### 4. Start the frontend and backend

In the first terminal:

```powershell
npm run dev
```

In a second terminal:

```powershell
$env:PATH = "C:\Program Files\Tesseract-OCR;$env:PATH"
$env:CARELEN_ENABLE_LOCAL_SYNTHETIC_OCR = "1"
.\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8765 --no-access-log
```

Open `http://localhost:3000` and choose **Upload a PDF report** or **Upload
report** in navigation. On first visit, create a local demo account with a
unique password of at least 12 characters; sign-in is required before using
the app. Do not reuse a password from another service. The account and session
database stay on this computer under `.local/`; this prototype does not store
reports or report history. Use only generated fictional sample files:

```powershell
.\.venv\Scripts\python.exe tools\generate_sample_report.py
```

`sample_lab_report.pdf` exercises the embedded text layer; the scanned example
uses the local Tesseract fallback. Keep the API bound to `127.0.0.1`; do not
expose it to a network.

If you do not want to use OCR, leave `CARELEN_ENABLE_LOCAL_SYNTHETIC_OCR`
unset. In that case the OCR endpoint remains disabled.

## Tests and checks

From the repository root:

```powershell
npm run typecheck
npm run lint
npm test
npm run build
```

Backend tests:

```powershell
.\.venv\Scripts\python.exe -m pytest backend\tests -q
```

The OCR and parser tests include synthetic PDF fixtures and stubbed Tesseract output;
running them does not require the Tesseract executable. A separate local OCR
smoke test verified the installed Tesseract engine against a generated
synthetic scan.

## Future direction (not implemented)

The following are proposed next-stage topics, not current project features:

1. Keep the first use case narrow: transcribe scanned lab reports for clinician
   verification; do not generate diagnoses, triage, or treatment recommendations.
2. Obtain a qualified clinical reviewer and define a validation set, measurable
   field-level accuracy requirements, review controls, and release criteria.
3. Have qualified India-specific privacy, security, legal, and regulatory
   advisors determine applicable obligations before processing real records.
4. Harden and independently review authentication, server-side authorization, private storage,
   retention, deletion, audit, backup, incident response, and hosting controls
   before a hosted multi-user pilot.
5. Decide separately whether to use hosted authentication, PostgreSQL, private
   object storage, or any AI provider. None of these production integrations is
   currently implemented.
6. If AI is later considered, document provider data handling and consent,
   validate its outputs independently, and keep clinician oversight. The
   current OCR workflow is not an AI integration.

Do not use real patient information until the appropriate clinical,
organizational, privacy, security, and regulatory approvals and controls are in
place. A successful build or test suite does not establish readiness for
clinical use.

## Related documentation

- [Root README](./README.md) — brief project overview and prototype notice.
- [Clinician extraction requirements](./docs/clinician-extraction-requirements.md) — functional requirements and review gates.
- [Local synthetic OCR setup](./docs/local-synthetic-ocr.md) — OCR-specific development instructions.

# VerifyFeed

VerifyFeed is a Chrome (Manifest V3) extension that lets people check images, video, audio and claims they see online. A FastAPI backend runs detectors and keeps the scan history. A dashboard is where people review their history and subscription, and where human fact-checkers resolve the cases people send them. A Next.js website presents the product, pricing and install guide.

The visual design is minimal and geometric (off-white, deep navy, violet accent, decorative cubes and connection lines). The geometry is decoration only: VerifyFeed has no blockchain, crypto or Web3 features.

It runs in two modes, and every screen shows which one is active:

| | **Demo mode** | **Real analysis mode** |
|---|---|---|
| Backend needed | No (extension and dashboard work offline) | Yes |
| Results | Deterministic, seeded scenarios, **labelled “Simulated” everywhere** | Output of real detectors, with provenance and uncertainty |
| When analysis fails | n/a | The scan is marked failed with an error code. Simulated results are **never** substituted. |

---

## Architecture

```
 Chrome extension (WXT, MV3)             Reviewer dashboard (React)
 popup · side panel · options ·          queue · case workspace · scans ·
 report/history · content script ·       audit log · demo feed
 service worker (context menus)
          │   typed client (@verifyfeed/sdk, types generated from OpenAPI)   │
          └───────────────────────────┬──────────────────────────────────────┘
                                      ▼
                         FastAPI  /api/v1  (auth, scans, cases, audit)
                                      │  1. persist scan (queued)  2. dispatch
                                      ▼
                        Queue: Celery + Redis   (or in-process "inline" for dev)
                                      ▼
                 Worker → services/analysis detectors → results DB (+ S3 artifacts)
                                      ▼
                  Scan report  →  fact-check case  →  reviewer resolution  →  audit log
```

Both clients use one `VerifyFeedClient` interface. It has two implementations: `HttpClient` (connected mode) and `DemoClient` (offline, simulated). UI code doesn't know which one it has.

### Repository layout

```
apps/
  extension/        WXT + React MV3 extension
  web/              Next.js website: landing, pricing, install guide (static export)
  dashboard/        Vite + React dashboard: home, scan history, reports, fact-check queue,
                    subscription & checkout, settings (+ standalone demo build)
  api/              FastAPI app (verifyfeed_api): routers, models, worker, Celery, CLI
packages/
  contracts/        openapi.json (exported from FastAPI), generated TS types,
                    demo-scenarios.json + demo photos (CC0/public domain, credited in demo-media-credits.json), plans.json (shared by TS and Python)
  sdk/              VerifyFeedClient: HttpClient + DemoClient engine
  ui/               shadcn/ui-style primitives + report components
  design-tokens/    Tailwind v4 theme tokens (light/dark, assessment tones)
services/
  analysis/         Detector interface, detectors, aggregation, evaluation tooling
infrastructure/
  docker/           Dockerfiles, docker-compose.yml, nginx.conf
  migrations/       Alembic environment and versions
tests/e2e/          Playwright: standalone demo, connected mode, extension
scripts/py.mjs      Runs the repo virtualenv's Python from npm scripts
scripts/demo.mjs    `npm run demo`: builds and serves the website and the demo dashboard
```

## Prerequisites

- Node.js 22+ and npm 10+
- Python 3.12+
- Optional: Docker (for the full Postgres/Redis/MinIO stack) and FFmpeg (for video detectors)

## Setup

```bash
npm install
python -m venv .venv
# Windows: .venv\Scripts\pip   ·   macOS/Linux: .venv/bin/pip
.venv/bin/pip install -e "services/analysis[audio]" -e "apps/api[dev]"
```

## Quick start

### 1. Standalone demo (no backend)

```bash
npm run demo
#   Website    http://localhost:3000   landing page, pricing, install guide
#   Dashboard  http://localhost:4173   home, scan history, reports, fact-check queue, subscription
```

You start as the demo reviewer. Open **Fact-Check Queue**, resolve a case, start a **New Scan**, and switch identities in the sidebar. Switch to *Sam Submitter* to see plan limits and try the **Subscription** page and demo checkout. Identity switching is a demo convenience only. The real API checks roles on the server.

### 2. Extension in demo mode

```bash
npm run build:extension
```

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose `apps/extension/.output/chrome-mv3`.
3. Pin VerifyFeed, then open the demo feed at http://localhost:4173/demo-feed (or `/demo-feed` on the dev dashboard).
4. Right-click an image and choose **Verify this media with VerifyFeed**. The result opens in the side panel and is marked inline on the post. Or open the popup and choose **Scan Image / Video / Audio / Text**.
5. **Go to VerifyFeed** (popup footer) opens the extension's own Scan History, Detailed Report and Subscription pages.

The extension acts as a submitter (Free plan, 15 scans a month) by default. Change the demo identity in its Settings.

For hot reload during development, use `npm run dev:extension`.

### 3. Connected mode (extension + dashboard + API, no Docker)

```bash
npm run db:migrate                  # SQLite at ./verifyfeed-dev.db by default
npm run db:seed-demo                # prints admin/reviewer/submitter logins (dev only)
npm run dev:api                     # http://localhost:8000  (ANALYSIS_MODE=demo by default)
npm run dev:dashboard               # http://localhost:5173  (connected to :8000)
```

In the extension, open **Settings**, choose **Connected**, and click **Connect**. Chrome asks you to approve access to that one server. Then sign in with a seeded account. Scans from the extension and cases in the dashboard are the same records.

To run real detectors instead of the demo engine, set `ANALYSIS_MODE=real` (see `.env.example`).

### 4. Full stack with Docker Compose

```bash
cp .env.example .env    # set SIGNING_SECRET, POSTGRES_PASSWORD, MINIO_ROOT_PASSWORD
docker compose -f infrastructure/docker/docker-compose.yml --env-file .env up --build
docker compose -f infrastructure/docker/docker-compose.yml exec api python -m verifyfeed_api.cli seed-demo
```

This starts the API on :8000, the dashboard on :8080, and the MinIO console on :9001. It also runs Postgres, Redis, a Celery worker, and Celery beat (stalled-job recovery and retention purge).

## Commands

| Command | What it does |
|---|---|
| `npm run typecheck` | `tsc` for every workspace (strict) |
| `npm run lint` | ESLint, Ruff lint, and Ruff format check |
| `npm test` | Vitest (sdk, ui, dashboard, extension) and pytest (analysis + API) |
| `npm run test:e2e` | Playwright. Run `npm run build:extension` first; it starts its own servers |
| `npm run build` | Production builds of the website, dashboard and extension |
| `npm run dev:web` | Next.js website dev server on http://localhost:3000 |
| `npm run contracts:generate` | Re-export OpenAPI from FastAPI and regenerate the TS types |
| `npm run check` | typecheck → lint → test → build |

After you change any API schema, run `npm run contracts:generate`. Type errors in the extension and dashboard then point at every call site that needs updating.

## Detection: what is real and what isn't

Each detector implements `Detector` (`services/analysis/verifyfeed_analysis/base.py`). The registry picks detectors by evidence type. Only **evaluated classifiers** and **explicit provenance declarations** count toward the overall assessment. Everything else is shown to reviewers as information only.

| Detector | Input | Status | Counts toward assessment? |
|---|---|---|---|
| `image.metadata` | image | Real. EXIF, IPTC `DigitalSourceType`, and C2PA marker detection (signatures **not** validated) | Only a creator-declared synthetic source type |
| `image.ela` | image | Real error level analysis (OpenCV), heatmap stored as an artifact | No. A heuristic aid for reviewers |
| `image.hf_classifier` | image | Transformers pipeline. **Disabled until an evaluation record exists** for the exact model revision | Yes, once evaluated |
| `audio.features` | audio | Real librosa measurements | No. Descriptive only |
| `video.probe` | video | Real ffprobe metadata. Reported as unavailable if FFmpeg is missing | No. Descriptive only |
| text / page | text | **No detector.** Source retrieval is not implemented | Always returns `insufficient_evidence` and suggests a human fact-check |

No model or accuracy metric ships with this repository. To enable the classifier, choose a model and supply your own labelled dataset:

```bash
HF_IMAGE_MODEL_ID=org/model HF_IMAGE_MODEL_REVISION=<commit> HF_IMAGE_SYNTHETIC_LABELS=artificial \
  python -m verifyfeed_analysis.evaluation.evaluate path/to/dataset --notes "source, licence, generators covered"
```

This computes the metrics from real predictions and writes them to `evaluation/evaluations.json`. The detector then runs, and its metrics appear in every report's provenance section. Install PyTorch and Transformers with `pip install -e "services/analysis[ml]"`.

Assessments are deliberately not verdicts. The possible values are `signals_detected`, `inconclusive`, `no_signals_found` and `insufficient_evidence`, and every report includes an uncertainty statement.

## Security and data handling

- **Authentication:** passwords are hashed with scrypt. Sessions use opaque bearer tokens, and only their SHA-256 is stored. Self-registration always creates a `submitter`; roles are granted with the CLI.
- **Authorization:** every request is checked on the server. Other users' scans return 404, not 403. Client-side role switching exists only in demo mode and protects nothing.
- **Extension permissions:** `activeTab`, `scripting`, `contextMenus`, `storage`, `sidePanel`. There are no default host permissions and no always-on content scripts. The page is read only after a click. Access to the API origin is an optional host permission, requested at runtime for exactly that origin.
- **Token handling:** the API token lives in `chrome.storage.session`, which Chrome keeps out of content scripts by default and clears when the browser closes. The content script holds no credentials, and no remote code is loaded.
- **CORS:** an explicit origin list. Wildcards are rejected at startup.
- **Uploads:** size-capped, and the file type is sniffed from its bytes (not from the extension or Content-Type).
- **SSRF:** server-side fetching allows http(s) only, on common ports. Every resolved IP must be globally routable. Connections are pinned to the validated IP (Host header and TLS SNI preserved), redirects are re-validated on every hop, and downloads are size-capped while streaming.
- **Media access:** media is private and served only through short-lived signed URLs (S3 presigned URLs, or HMAC-signed URLs for local storage).
- **Retention:** scans expire after `RETENTION_DAYS`. Celery beat purges expired scans along with their media and artifacts. Owners can delete a scan at any time, and admins can trigger a purge.
- **Audit:** scan submission, deletion, case open, assignment, resolution and reopening are written to an append-only audit log with before/after data.
- **Plans and quotas:** each submitter's monthly scan allowance, scan retention (history window), report level and exports come from their plan and are enforced by the backend (`apps/api/verifyfeed_api/billing.py`). Reviewers and admins are exempt from allowances. The demo engine mirrors the same rules.

## Subscriptions (demonstration billing)

Plans are defined once in `packages/contracts/plans.json` (Free, Pro, Team). Prices are **illustrative** and configurable there. The API reads the same file (`PLANS_PATH` overrides it).

| | Free | Pro | Team |
|---|---|---|---|
| Scans per month | 15 | 500 | custom (contact sales) |
| History / retention | 30 days | 1 year | 2 years |
| Summary, sources, evidence, fact-check requests | ✓ | ✓ | ✓ |
| Detector provenance (Details tab) | locked | ✓ | ✓ |
| JSON export | | ✓ | ✓ |

Checkout is a **demonstration**. It never asks for card or payment details, takes no money, and records the plan straight away (`POST /api/v1/billing/checkout`). Cancelling keeps the plan until the period ends. Billing changes are written to the audit log. Plans change allowances and report detail. They never change how a result is calculated.

## Admin analytics dashboard

`/admin` in the dashboard (admins only): Overview, Scan, Fact-Check, User and Subscription analytics, System Health (with a processing-jobs table), platform activity and settings. "Reports" and "Manage Reviews" in the top bar reuse the scan list and the Fact-Check Queue.

* **Server-enforced.** `GET /api/v1/admin/analytics | activity | system-health | jobs` require the `admin` role and return aggregates only (no emails, no per-user rows). Reviewers and submitters get 403; the UI shows an "Administrators only" page, but that is not the security boundary.
* **Definitions travel with the data.** Every response includes the definition of each metric (shown in the ⓘ tooltips and the CSV export): active users = distinct accounts that submitted a scan in the period; failure rate = failed ÷ (completed + failed); pending reviews and in-review are current snapshots, resolved counts cases resolved in the period; detection categories are shares of completed scans and overlap, so they need not sum to 100%. Days are UTC; the comparison period is the same length immediately before.
* **Filters** (date range, comparison, interval, content type, scan status, user segment) live in the URL, so drill-downs and shared links keep them. Export: CSV built from the same response the page shows, or print to PDF.
* **Demo mode** uses a deterministic synthetic dataset (`packages/sdk/src/demo/analytics.ts`, ~420 scans/day, seeded per UTC day) labelled "Demo data · synthetic" everywhere, because the small demo workspace cannot show platform-scale numbers. Drill-downs open the real demo workspace, which holds only the seeded scans and cases. The 99.9% uptime figure exists only in demo mode; a live deployment reports "uptime not monitored" because nothing measures it.
* The overdue threshold is `REVIEW_OVERDUE_HOURS` (default 48). Revenue is not shown: billing is a demonstration.

## Job processing

1. The API **commits** the scan as `queued` before dispatching.
2. The worker claims the job with a conditional `UPDATE` (`queued`, or `processing` with an expired lease). Duplicate or concurrent deliveries do nothing.
3. Results replace any partial results in a single transaction.
4. Transient errors (network, 5xx) re-queue with backoff up to `MAX_ATTEMPTS`. Permanent errors (blocked URL, unsupported media) fail immediately with an error code.
5. Celery uses `acks_late`, and beat re-dispatches stalled jobs. The inline dev executor resumes queued work on startup.

## Notes and deviations from the requested stack

- **Local database:** local development and tests use SQLite through the same SQLAlchemy models and Alembic migrations. Docker Compose and production use PostgreSQL, and production refuses to start on SQLite.
- **Queue without Redis:** `QUEUE_BACKEND=inline` runs the same worker code in a thread pool. Celery is tested in eager mode.
- **TypeScript version:** pinned to 5.9 because typescript-eslint and openapi-typescript do not yet support TypeScript 6.1+/7.
- **Website vs dashboard:** the public website is Next.js (static export) as requested. The dashboard stays a Vite SPA because it already existed and works offline in demo mode. Both share `@verifyfeed/ui` and the design tokens.
- **Wireframe wording:** “Confidence score” is shown as **“Signal score”**, and headlines say “Signs of AI generation” rather than “Likely AI-generated”, because the number is detector signal strength, not a calibrated probability. The Content Analysis rows (AI Generation, Recycled Content, Manipulation Signs, Source Verification) show a percentage only when an evaluated detector produced one. Otherwise they say *Not assessed*, *Needs review* or *Informational*. Source matches and citations are never invented. VerifyFeed does no reverse-image search.
- **shadcn/ui components:** written in the shadcn/ui style (Radix primitives, `cva`, `tailwind-merge`) in `packages/ui`, instead of being generated by the shadcn CLI, so the extension and dashboard can share them.
- **Demo-mode sync:** demo data lives in browser storage per app (`chrome.storage.local` for the extension, `localStorage` for the dashboard). Records are shared between the two only in connected mode.

## Known limitations

- No evaluated ML model is bundled, so real mode reports `insufficient_evidence` for most media until you evaluate one.
- Video and audio detectors are descriptive only. Text claims have no automated detector.
- C2PA manifests are detected but not cryptographically validated.
- Media embedded as `data:` or `blob:` URLs can't be fetched by the server. Users must save and upload those files.
- The Docker Compose stack has not been run in the environment where this code was written.

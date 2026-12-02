<div align="center">

<img src="https://img.shields.io/badge/VERIFYFEED-0D33B3?style=for-the-badge&labelColor=000099" alt="VerifyFeed" />

# VerifyFeed

### Verify what you see. Trust what you share.

A browser extension and web platform that helps people check images, videos, audio and text for signs of AI generation, manipulation and misleading context, and send doubtful posts to human fact-checkers.

<p>
  <img src="https://img.shields.io/badge/Project-Thesis%20Prototype-1A66CC?style=flat-square" alt="Thesis prototype" />
  <img src="https://img.shields.io/badge/Extension-Chrome%20MV3-2699E6?style=flat-square" alt="Chrome MV3 extension" />
  <img src="https://img.shields.io/badge/API-FastAPI-0D33B3?style=flat-square" alt="FastAPI" />
</p>

[About](#about) • [What's included](#whats-included) • [Run it locally](#run-it-locally) • [Troubleshooting](#troubleshooting)

</div>

---

## About

AI tools can now produce realistic photos, voices and text, and old photos are often reshared as breaking news. VerifyFeed puts a verification step where people scroll: right-click a picture, or open the extension popup, and get a report that explains what was checked and what was found.

VerifyFeed is built around three ideas:

- **Explain, don't just score.** Every result links to the evidence behind it: which detector ran, what it measured, and its known limits. When nothing evaluated applies, the report says "Not assessed" instead of inventing a number.
- **Signals, not verdicts.** A high score means a detector found patterns it associates with generation or editing. It is not proof that content is fake, and the interface never presents it that way.
- **People make the final call.** Any scan can be escalated to a Fact-Check Queue, where reviewers resolve it with a public rationale that appears in the original report.

VerifyFeed is an academic thesis prototype.

## What's included

| Part | What it does |
|---|---|
| **Browser extension** (WXT, React, Manifest V3) | Popup with Scan Image / Video / Audio / Text, right-click scanning, a side panel with results, and an inline warning on the post. |
| **Website** (Next.js) | Landing page, pricing, and install guide. |
| **Dashboard** (React, Vite) | Scan history, detailed reports, the Fact-Check Queue, subscriptions, an audit log, and an admin analytics area (`/admin`). |
| **API** (Python, FastAPI) | Accounts and roles, scans, fact-check cases, plan limits, and admin analytics. Roles are enforced on the server. |
| **Analysis service** (Python) | A demo engine that returns clearly labelled simulated results, plus real detectors (metadata and provenance checks, error-level analysis) that can be switched on. |

**Demo mode vs real analysis.** Out of the box, results come from a demo engine and are labelled **Simulated** everywhere. Simulated results are for trying the product and must not be cited as evidence. Billing is also a demonstration: prices are illustrative, and no payment details are ever collected.

## Run it locally

All commands run from the `verifyfeed` folder.

### Prerequisites

- [Node.js](https://nodejs.org/) 22 or newer (includes npm)
- [Python](https://www.python.org/) 3.12 or newer
- Google Chrome, for the extension
- Optional: [FFmpeg](https://ffmpeg.org/) (video detectors in real mode) and Docker (full production-like stack)

### 1. Install

```bash
cd verifyfeed
npm install
python -m venv .venv
```

Then install the Python packages into that virtual environment:

```powershell
# Windows (PowerShell)
.venv\Scripts\pip install -e "services/analysis[audio]" -e "apps/api[dev]"
```

```bash
# macOS / Linux
.venv/bin/pip install -e "services/analysis[audio]" -e "apps/api[dev]"
```

### 2. Quickest start: the standalone demo (no backend)

```bash
npm run demo
```

This builds and serves two sites:

| Site | Address |
|---|---|
| Website | http://localhost:3000 |
| Dashboard | http://localhost:4173 |

Everything runs in the browser with sample data, so no database or API is needed.

- **Switch roles** with **Demo identity** in the dashboard sidebar:
  - **Riley Reviewer** works the Fact-Check Queue.
  - **Sam Submitter** has Free-plan limits and can try the demo checkout.
  - **Avery Admin** can open the analytics dashboard at http://localhost:4173/admin.
- **Practise on a sample feed:** http://localhost:4173/demo-feed shows fictional posts with real, openly licensed photos.

Stop the demo with `Ctrl + C`.

### 3. Load the browser extension

```bash
npm run build:extension
```

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose `verifyfeed/apps/extension/.output/chrome-mv3`.
3. Pin VerifyFeed to the toolbar.
4. With the demo running, open http://localhost:4173/demo-feed.
5. Right-click an image and choose **Verify this media with VerifyFeed**, or open the popup and pick **Scan Image**, **Video**, **Audio** or **Text**.

After rebuilding, click **Reload** on the VerifyFeed card in `chrome://extensions`. For hot reload while developing, use `npm run dev:extension` instead.

### 4. Connected mode: extension, dashboard and a real API

This runs the full system on your machine with a local SQLite database. Docker is not needed. Use three terminals:

```bash
# Terminal 1: create the database and demo accounts (one time)
npm run db:migrate
npm run db:seed-demo      # prints the admin, reviewer and submitter logins

# Terminal 1: start the API
npm run dev:api           # http://localhost:8000  (API docs at /docs)

# Terminal 2: start the dashboard
npm run dev:dashboard     # http://localhost:5173
```

- **Dashboard:** sign in at http://localhost:5173 with one of the printed accounts.
- **Extension:** open its **Settings**, choose **Connected**, click **Connect**, approve access to `localhost:8000`, and sign in. Scans from the extension and cases in the dashboard are now the same records.
- **Real detectors:** results are simulated by default. To use real analysis, copy `.env.example` to `.env`, set `ANALYSIS_MODE=real`, and restart the API.

### 5. Optional: the full stack with Docker

This starts Postgres, Redis, MinIO and Celery workers, like a production setup:

```bash
cp .env.example .env      # then set SIGNING_SECRET, POSTGRES_PASSWORD and MINIO_ROOT_PASSWORD
docker compose -f infrastructure/docker/docker-compose.yml --env-file .env up --build
docker compose -f infrastructure/docker/docker-compose.yml exec api python -m verifyfeed_api.cli seed-demo
```

| Service | Address |
|---|---|
| API | http://localhost:8000 |
| Dashboard | http://localhost:8080 |
| MinIO console | http://localhost:9001 |

### Useful commands

| Command | What it does |
|---|---|
| `npm run check` | Typecheck, lint, all unit tests, and production builds |
| `npm test` | Unit tests (Vitest and pytest) |
| `npm run test:e2e` | Browser tests with Playwright (run `npm run build:extension` first) |
| `npm run dev:web` | Website dev server on http://localhost:3000 |
| `npm run contracts:generate` | Regenerate the TypeScript API types after changing the API |

## Troubleshooting

- **"Port already in use" when starting the demo.** Another copy is still running. Stop it with `Ctrl + C` in its terminal. If you've lost that terminal, find the process on Windows with `Get-NetTCPConnection -LocalPort 4173` and stop it with `Stop-Process -Id <PID>`.
- **The dashboard shows old data or missing thumbnails.** Open **Settings** in the dashboard and click **Reset demo data** in the Demo identity card. The extension has the same button in its own Settings.
- **The extension didn't pick up a change.** Rebuild it, then click **Reload** in `chrome://extensions`.
- **`npm run dev:api` can't find Python packages.** Make sure step 1 installed them into `verifyfeed/.venv`. The npm scripts use that virtual environment automatically.

## More documentation

[`verifyfeed/README.md`](verifyfeed/README.md) covers the architecture, which detectors are real, the security and data-handling rules, plan limits, admin analytics definitions, and known limitations.

## License

A license has not been chosen yet. Until one is added, no permission is granted to reuse, modify or redistribute this code.

<div align="center">

**VerifyFeed** · *Verify what you see. Trust what you share.*

</div>

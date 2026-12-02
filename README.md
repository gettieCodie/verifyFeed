
<div align="center">

<img src="https://img.shields.io/badge/VERIFYFEED-0D33B3?style=for-the-badge&labelColor=000099" alt="VerifyFeed" />

# VerifyFeed

### Verify what you see. **Trust what you share.**

**AI-assisted content verification, built for a more informed internet.**

Analyze images, videos, audio, and text for possible AI generation, manipulation, recycled content, and misleading claims — with explainable findings and a human fact-checking workflow.

<p>
  <img src="https://img.shields.io/badge/Project-Thesis%20Prototype-1A66CC?style=flat-square" />
  <img src="https://img.shields.io/badge/Platform-Browser%20Extension-2699E6?style=flat-square" />
  <img src="https://img.shields.io/badge/Status-In%20Development-0D33B3?style=flat-square" />
  <img src="https://img.shields.io/badge/Design-Blue%20%26%20Minimal-33CCFF?style=flat-square" />
</p>

[About](#-about-verifyfeed) •
[Features](#-core-features) •
[Architecture](#-system-architecture) •
[Roadmap](#-development-roadmap)

</div>

---

## ✨ About VerifyFeed

In an era where artificial intelligence can generate highly realistic images, videos, audio, and written content, distinguishing authentic information from manipulated or misleading material has become increasingly challenging.

**VerifyFeed** is an AI-powered content verification platform designed to help users evaluate digital media directly from their browser.

Our mission is simple:

> **Make digital content verification accessible, understandable, and transparent for everyone.**

VerifyFeed is designed to combine automated content analysis, source verification, and human fact-checking to support informed decisions.

The platform is being developed as an academic thesis project.

---

## 🚀 Core Features

<table>
<tr>
<td width="50%">

### 🔍 AI Content Analysis

Analyze supported digital content for potential AI generation, manipulation, or misleading information.

- Image Analysis
- Video Analysis
- Audio Analysis
- Text Analysis

</td>
<td width="50%">

### 📊 Detailed Verification Reports

Understand why digital content may have been flagged.

- Content Analysis
- Confidence Indicators
- Source Verification
- Explainable Findings

</td>
</tr>
<tr>
<td width="50%">

### 🕒 Scan History

Keep track of previous scans and revisit verification results.

- Searchable Records
- Content Type Filters
- Previous Reports
- Scan Timestamps

</td>
<td width="50%">

### 🛡️ Human Fact-Checking

Escalate questionable content for further investigation.

- Pending Reviews
- In-Review Cases
- Resolved Cases
- Reviewer Decisions

</td>
</tr>
<tr>
<td width="50%">

### 📈 Admin Analytics

Monitor platform performance and verification activity.

- Scan Activity
- Active Users
- Content Distribution
- Review Queue Analytics
- System Health

</td>
<td width="50%">

### 💳 Subscription Management

Manage usage allowances and premium features.

- Free Plan
- Pro Plan
- Team Plan
- Scan Usage Tracking
- Account Management

</td>
</tr>
</table>

> **Development note:** These describe the planned VerifyFeed product capabilities. Individual features should be considered in development until their implementations are verified.

---

## 🎨 Design Philosophy

VerifyFeed follows a **minimalist, premium, and futuristic design philosophy** inspired by modern technology platforms.

The interface emphasizes:

- Clean layouts and intuitive navigation
- Blue-and-white visual identity
- Accessible typography
- Smooth microinteractions
- Meaningful data visualization
- Transparent verification results

### Official Color Palette

| Color | Hex | Usage |
|---|---|---|
| Electric Cyan | `#33CCFF` | Highlights |
| Sky Blue | `#2699E6` | Interactive elements |
| Royal Blue | `#1A66CC` | Charts and illustrations |
| Deep Blue | `#0D33B3` | Primary components |
| Midnight Blue | `#000099` | Dark accents |

### Interface Previews

**Landing Page**

![VerifyFeed Landing Page](docs/landing-page.png)

**Admin Analytics Dashboard**

![VerifyFeed Admin Dashboard](docs/admin-dashboard.png)

*The images above represent the intended UI/UX design. Metrics and analysis results shown in the concepts are illustrative.*

---

## ⚙️ How VerifyFeed Works

VerifyFeed is designed to make content verification simple and accessible.

**Step 1 — Select Content**

Choose an image, video, audio recording, or text to analyze.

**Step 2 — Start Verification**

Submit the content for analysis using the available verification methods.

**Step 3 — Review Results**

Examine analysis indicators, explanations, available source matches, and limitations.

**Step 4 — Take Action**

Save the report, review previous scans, or escalate uncertain cases for human fact-checking.

### Verification Workflow

```mermaid
flowchart TD
    A[Select Content] --> B[Submit Scan]
    B --> C[Content Analysis]
    C --> D[Verification Results]
    D --> E[Detailed Report]
    E --> F[Scan History]
    E --> G{Needs Human Review?}
    G -->|Yes| H[Fact-Check Queue]
    H --> I[Human Reviewer]
    I --> J[Case Resolution]
    G -->|No| K[Interpret Findings]
```

**Important:** Automated detection results are indicators, not definitive proof that content is false or AI-generated.

---

## 🏗️ System Architecture

VerifyFeed is designed as a modular application with separate components for the website, browser extension, backend, analysis services, and administration.

### Proposed Technology Stack

| Layer | Technology |
|---|---|
| Browser Extension | WXT, React, TypeScript |
| Extension Standard | Chrome Manifest V3 |
| Website | Next.js, React |
| UI Framework | Tailwind CSS, shadcn/ui |
| Animations | Motion for React |
| Charts | Recharts |
| Backend | Python, FastAPI |
| Database | PostgreSQL |
| Background Processing | Redis, Celery |
| AI Model Integration | PyTorch, Hugging Face |
| Image Processing | OpenCV, Pillow |
| Video Processing | FFmpeg, OpenCV |
| Audio Processing | FFmpeg, librosa |
| Testing | Vitest, Playwright, pytest |

The final implementation may use a subset of these technologies depending on validated system requirements.

### Architecture Diagram

```mermaid
flowchart TB
    A[VerifyFeed Website]
    B[Browser Extension]
    C[Admin Dashboard]

    A --> D[FastAPI Backend]
    B --> D
    C --> D

    D --> E[(PostgreSQL)]
    D --> F[Processing Queue]
    D --> G[File Storage]

    F --> H[AI Analysis Services]
    H --> E
```

---

## 📂 Proposed Project Structure

```text
verifyfeed/
│
├── apps/
│   ├── website/
│   │   └── Marketing Website
│   │
│   ├── extension/
│   │   └── Browser Extension
│   │
│   ├── dashboard/
│   │   └── Admin Dashboard
│   │
│   └── api/
│       └── Backend API
│
├── packages/
│   ├── ui/
│   ├── contracts/
│   └── design-tokens/
│
├── services/
│   └── analysis/
│
├── infrastructure/
│
├── tests/
│
└── README.md
```

This represents the intended modular structure, not necessarily the repository's current directory layout.

---

## 📊 Admin Analytics Dashboard

VerifyFeed includes a planned administrative workspace for monitoring operational activity and identifying issues requiring attention.

### Dashboard Modules

| Module | Description |
|---|---|
| Overview | Platform KPIs and activity |
| Scan Analytics | Verification trends and scan volume |
| Fact-Check Analytics | Review workload and resolution metrics |
| User Analytics | Account activity and adoption |
| Subscription Analytics | Plan distribution and billing trends |
| System Health | Processing failures and performance |

### Key Metrics

- Total Scans
- Active Users
- Pending Reviews
- Scan Failure Rate
- Content Type Distribution
- Review Resolution Time
- Subscription Activity
- System Processing Status

Charts are selected according to their purpose, including line charts for trends, bar charts for comparisons, and donut charts for appropriate distributions.

---

## 🗺️ Development Roadmap

### Phase 1 — Foundation
- [ ] Complete project architecture
- [ ] Establish shared design system
- [ ] Implement authentication
- [ ] Configure database and API

### Phase 2 — Browser Extension
- [ ] Build extension popup
- [ ] Add image scanning workflow
- [ ] Add video scanning workflow
- [ ] Add audio scanning workflow
- [ ] Add text scanning workflow

### Phase 3 — Verification
- [ ] Implement demonstration analysis engine
- [ ] Develop scan results interface
- [ ] Create detailed reports
- [ ] Add persistent scan history
- [ ] Implement source evidence integration

### Phase 4 — Administration
- [ ] Create fact-check queue
- [ ] Implement reviewer workflow
- [ ] Build admin analytics
- [ ] Add user administration
- [ ] Add system monitoring

### Phase 5 — Subscriptions
- [ ] Implement subscription plans
- [ ] Add scan-credit management
- [ ] Integrate sandbox checkout
- [ ] Create account billing interface

### Phase 6 — Testing and Deployment
- [ ] Validate AI integration
- [ ] Perform security testing
- [ ] Run end-to-end tests
- [ ] Optimize performance
- [ ] Prepare deployment

*Roadmap items remain unchecked until confirmed implemented.*

---

## 💻 Getting Started

VerifyFeed is currently in development. The complete installation process will be documented once the application structure and build scripts are finalized.

### Planned Prerequisites

- Node.js LTS
- npm
- Python
- PostgreSQL
- Redis
- Google Chrome

### Browser Extension Installation

Once a working extension build is available:

1. Open Google Chrome.
2. Navigate to `chrome://extensions`.
3. Enable **Developer mode**.
4. Select **Load unpacked**.
5. Choose the generated extension build directory.

The extension can then be tested locally.

Exact build commands will be provided after verification against the committed repository.

---

## 🔐 Responsible AI and Privacy

VerifyFeed aims to support responsible content verification.

The system should follow these principles:

**Transparency**

Communicate how analysis results are generated and what their limitations are.

**Human Oversight**

Automated analysis should support, not replace, human judgment.

**Evidence-Based Findings**

Source matches and external references must be supported by actual evidence.

**Privacy**

User-submitted content should be protected using appropriate security, access-control, and retention practices.

**Uncertainty Awareness**

AI-generated content detection is not infallible. Results must not be interpreted as definitive proof.

---

## 🤝 Contributing

VerifyFeed is an academic project under development.

Suggestions, issue reports, and improvements are welcome through the repository's available collaboration channels.

Contribution guidelines will be added as the project matures.

---

## 📜 License

A license has not yet been selected.

Until a license is added, this README does not grant permission to reuse, modify, or redistribute the source code.

---

<div align="center">

### Building a more trustworthy digital experience.

**VerifyFeed**

*Verify what you see. Trust what you share.*

Made with 💙 for a more informed internet.

</div>

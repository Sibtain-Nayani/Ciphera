<div align="center">

```
 ██████╗██╗██████╗ ██╗  ██╗███████╗██████╗  █████╗
██╔════╝██║██╔══██╗██║  ██║██╔════╝██╔══██╗██╔══██╗
██║     ██║██████╔╝███████║█████╗  ██████╔╝███████║
██║     ██║██╔═══╝ ██╔══██║██╔══╝  ██╔══██╗██╔══██║
╚██████╗██║██║     ██║  ██║███████╗██║  ██║██║  ██║
 ╚═════╝╚═╝╚═╝     ╚═╝  ╚═╝╚══════╝╚═╝  ╚═╝╚═╝  ╚═╝
```

**Irreversible document redaction. Built for teams that actually read their threat model.**

[![DPDP Act 2023](https://img.shields.io/badge/DPDP%20Act%202023-Aligned-4ade80?style=flat-square)](#compliance-and-security-controls)
[![GDPR Art. 25](https://img.shields.io/badge/GDPR%20Art.%2025-Aligned-4ade80?style=flat-square)](#compliance-and-security-controls)
[![Inference](https://img.shields.io/badge/Inference-Local%20Only-f97316?style=flat-square)](#system-architecture)
[![Next.js](https://img.shields.io/badge/Next.js-16-0f172a?style=flat-square)](https://nextjs.org)
[![FastAPI](https://img.shields.io/badge/FastAPI-Python%203.11-0f172a?style=flat-square)](https://fastapi.tiangolo.com)

*Aadhaar, PAN, GSTIN, IFSC, financial identifiers, and clinical PII detected, excised at the PDF bytecode level, and verified before a single byte leaves your perimeter.*

[Threat Model](#the-problem-with-black-boxes) | [Pipeline](#detection-and-verification-pipeline) | [Architecture](#system-architecture) | [Redaction Modes](#redaction-modes) | [Deployment](#deployment) | [REST API](#rest-api) | [Compliance](#compliance-and-security-controls)

</div>

---

## The Problem With "Black Boxes"

Most PDF redaction tools paint a `#000000` rectangle over sensitive text and call it security. Press `Ctrl+A`, `Ctrl+C`, and the "redacted" Aadhaar number pastes straight into Notepad because the underlying `Tj`/`TJ` text operators inside the PDF `/Contents` stream were never touched. The remaining tools solve this by uploading your confidential patient discharge summaries, KYC packets, and legal contracts to someone else's cloud API, trading one breach surface for another.

Ciphera refuses both compromises:

- **Zero external egress**: Every ML model, OCR engine, database, worker queue, and web workspace runs inside your own Docker boundary.
- **Physical stream excision**: `PyMuPDF` (`fitz`) removes target text operators, glyph bounding regions, and residual metadata directly from the PDF content stream rather than painting over them.
- **Fail-closed verification**: Every exported artifact passes a four-layer residual leak audit. If a degraded or rasterized scan cannot be certified clean, Ciphera quarantines the job as `REVIEW_REQUIRED` instead of shipping a silent leak.

---

## Where Standalone Presidio and Pure NER Break

Running Microsoft Presidio or a generic spaCy model out of the box on Indian enterprise, clinical, and KYC documents fails in five predictable ways:

1. **No structural checksum validation**: Standard regex/NLP recognizers match any 12-digit number as an Aadhaar candidate or miss valid ones with OCR noise. Ciphera enforces **Verhoeff-D5** checksums on Aadhaar and structural/check-digit rules on PAN, GSTIN, and IFSC.
2. **Context reclassification**: Pure NER models routinely overwrite a valid 12-digit Aadhaar or 10-character PAN as a `DATE`, `CARDINAL`, or `QUANTITY` when surrounding prose is noisy. Ciphera applies **Type-Lock** (`>= 0.80` checksum-verified regex confidence) so downstream NER layers cannot downgrade or relabel locked identifiers.
3. **Blindness to table columns**: Row-by-row text extraction loses header context in multi-column KYC and financial tables. `ColumnarInferenceEngine` propagates verified column headers down to unflagged cells in the same column.
4. **OCR typo drop-off & Hindi scripts**: Real scanned documents turn `0` into `O`, `1` into `I`, and mix English headers with Devanagari values. `FuzzyOCRChecksumValidator` repairs single-character OCR corruptions on Aadhaar/PAN, while dedicated Devanagari and bilingual pipelines handle mixed-script inputs.
5. **Detection without destruction**: Presidio returns character offsets (`start`, `end`); it does not excise PDF `/Contents` streams, scrub metadata, or verify that zero residual bytes survived. Ciphera pairs detection with `PyMuPDF` stream excision and a four-layer zero-trust audit.

---

## Detection and Verification Pipeline

Every uploaded document moves through canonical parsing, a four-stage detection ensemble, contextual ML false-positive filtering, human-in-the-loop review, physical excision, and a fail-closed release gate.

```mermaid
flowchart TD
    A["Input Document (PDF, DOCX, Image, TXT, CSV, MD)"] --> B["Canonical Parser & OCR (PyMuPDF + Tesseract Eng/Hin)"]
    B --> C["Stage 1: Regex + Checksums (Verhoeff-D5, PAN, GSTIN, IFSC) + Fuzzy OCR"]
    C --> D["Stage 2: Microsoft Presidio NLP Recognizers"]
    D --> E["Stage 3: spaCy NER (en_core_web_lg + Devanagari)"]
    E --> F["Stage 4: Weighted Consensus, Columnar Table Inference & Type-Lock"]
    F --> G["Phase 5: Contextual ML Classifier (Filters Headers, Units, Totals)"]
    G --> H["Human-in-the-Loop Review (Approve, Reject, Replace / Mask / Blackout)"]
    H --> I["Physical Stream Excision (PyMuPDF Content Stream / OpenCV Raster)"]
    I --> J{"4-Layer Residual Audit & Scan Gate"}
    J -- "Clean Digital Artifact" --> K["Verified Release (Audit Record + Signed Webhook)"]
    J -- "Raster / Uncertain" --> L["Quarantined: REVIEW_REQUIRED (Blocked From Download)"]
```

### Stage-by-Stage Breakdown

1. **Canonical Parsing & OCR (`DocumentParser`)**: Extracts text spans, layout coordinates (`BoundingBox`), and page-level metadata while flagging raster/scanned pages (`has_scanned_pages`) before any detection runs.
2. **Stage 1: Regex, Checksums & Fuzzy OCR Recovery**: Matches structured Indian and global identifiers with deterministic validation (for example Verhoeff-D5 checksum on 12-digit Aadhaar numbers, state + PAN embed checks on GSTIN), plus `FuzzyOCRChecksumValidator` to recover OCR typos such as `O`/`0` or `I`/`1` on scanned documents.
3. **Stage 2: Microsoft Presidio NLP**: Evaluates unstructured context using custom and built-in recognizers for names, phone numbers, emails, credit cards, SSN/TIN, and network identifiers.
4. **Stage 3: spaCy NER & Bilingual Devanagari Support**: Runs `en_core_web_lg` alongside `xx_ent_wiki_sm` and Hindi/Devanagari recognizers for mixed-script documents.
5. **Stage 4: Weighted Consensus, Columnar Inference & Type-Lock**:
   - **Type-Lock (`>= 0.80`)**: Pure NER models frequently misclassify a 12-digit Aadhaar or 10-character PAN as a `DATE` or `QUANTITY` when surrounding prose is noisy. Once Stage 1 locks a checksum-validated identifier, downstream NER layers cannot reclassify it.
   - **Columnar Table Inference (`ColumnarInferenceEngine`)**: Propagates column header context across table cells so unflagged values under columns like `Aadhaar` or `PAN` are recovered consistently.
6. **Phase 5: Contextual ML Classifier (`ContextualMLClassifier`)**: Filters benign structural tokens (invoice totals, currency symbols, table headers, units) and routes detections into `accepted`, `pending` (human review), or `rejected` based on policy mode (`balanced`, `high_recall`, `high_precision`).

### Four-Layer Zero-Trust Verification (`VerificationEngine`)

Before any file is released for download:
- **L1 Text Stream Sweep**: Re-parses the output PDF/text to verify zero accepted PII substrings survive in the extracted text stream.
- **L2 Raw Byte / Object Sweep**: Scans underlying PDF objects and metadata for residual unexcised strings.
- **L3 Visual / Raster Check**: Verifies pixel-level redaction integrity on image and rasterized regions.
- **L4 Fail-Closed Scan Quarantine**: Digital-native PDFs clear to `VERIFIED` and `COMPLETED`; scanned/image-only PDFs where OCR uncertainty cannot mathematically guarantee zero residual PII are quarantined to `REVIEW_REQUIRED` (`HTTP 422` on download) until manually cleared.

---

## System Architecture

```mermaid
flowchart LR
    subgraph Perimeter["Your Infrastructure (0 External Egress)"]
        direction LR
        UI["Web Workspace (Next.js 16, React 19, TypeScript, Tailwind CSS 4)"]
        Mobile["Mobile / Android Client (Shared REST API)"]
        API["Backend API (FastAPI, Python 3.11, SecurityHeadersMiddleware)"]
        Worker["Async Worker (Celery + Redis 7)"]
        Engine["Redaction & Verification (Presidio, spaCy, PyMuPDF, OpenCV, Tesseract)"]
        DB[("PostgreSQL 15 (Users, Orgs, Documents, Jobs, Audit)")]
        Store[("Local Volume / S3-Compatible Storage")]

        UI <-- "HTTPS / JWT" --> API
        Mobile <-- "HTTPS / JWT" --> API
        API --> Engine
        API --> DB
        API --> Store
        API -- "Enqueue" --> Worker
        Worker --> Engine
        Worker --> DB
        Worker --> Store
    end
```

### Repository Overview

Ciphera spans a shared FastAPI redaction backend, a Next.js web workspace, mobile client support, and a reproducible evaluation suite:

```text
Ciphera/
├── README.md
└── v3/                             # Active platform stack (Web, API, Celery Worker, Research)
    ├── docker-compose.yml          # 5-service orchestration (postgres, redis, backend, celery_worker, frontend)
    ├── backend/
    │   ├── main.py                 # FastAPI entrypoint, CORS (web + Android), CSP/HSTS headers
    │   ├── Dockerfile              # Python 3.11 + Tesseract (eng/hin) + spaCy models + YuNet ONNX
    │   ├── alembic/                # PostgreSQL schema migrations
    │   ├── app/
    │   │   ├── api/                # Auth, Org, Documents, Audit endpoints
    │   │   ├── core/               # Config, SQLAlchemy DB, Celery app
    │   │   ├── models/             # Identity & Document/Job ORM models
    │   │   ├── schemas/            # Pydantic request/response & CanonicalDocument schemas
    │   │   ├── services/           # Detection, Decision, Redaction, Verification, Storage engines
    │   │   └── tasks/              # Celery async redaction worker tasks
    │   └── feature*.py             # Bilingual Hindi, OCR, ML scoring, API keys, Webhooks, Synthetic, Audit PDF
    ├── frontend/
    │   ├── Dockerfile              # Multi-stage Next.js 16 standalone production build
    │   └── src/                    # App Router pages, Interactive Tablet, Half-Moon Sidebar, Canvas & Review Modals
    └── research/                   # Held-out benchmark, Presidio baseline comparison & CPU/GPU timing scripts
```

---

## Redaction Modes

Configure default actions per entity type in **Settings -> Detection -> Redaction Rules**, or override individual entities inside the **Human-in-the-Loop Review** screen before exporting:

| Mode | PDF & Image Output | Text Output | Underlying PDF Stream |
|---|---|---|---|
| **Blackout** | Solid `#000000` rectangle | Solid block characters | Permanently excised |
| **Mask** | Black rectangle displaying masked value preserving last 4 characters (e.g. `XXXX XXXX 9901`) | Masked string (`XXXX XXXX 9901`) | Permanently excised |
| **Replace** | Black rectangle displaying typed placeholder (e.g. `[PAN_NUMBER]`) | Typed placeholder (`[PAN_NUMBER]`) | Permanently excised |

---

## Deployment

### Option 1: Docker Compose (Recommended)

All five services (`postgres`, `redis`, `backend`, `celery_worker`, `frontend`) are configured in `v3/docker-compose.yml`.

```bash
git clone https://github.com/Sibtain-Nayani/Ciphera.git
cd Ciphera/v3

# Copy and configure environment variables
cp .env.example .env

# Build all production images
docker compose build

# Start the stack in detached mode
docker compose up -d

# Inspect service health and logs
docker compose ps
docker compose logs -f backend celery_worker
```

- Web Workspace: `http://localhost:3000`
- Backend API: `http://localhost:8000`
- OpenAPI Docs (disabled automatically when `ENV=production`): `http://localhost:8000/docs`

### Option 2: Manual Local Development

**Prerequisites**: Python `3.11+`, Node.js `22+`, PostgreSQL `15+`, Redis `7+`, and Tesseract OCR (`eng` + `hin` language packs).

```bash
# 1. Backend API
cd v3/backend
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python -m spacy download en_core_web_lg
python -m spacy download xx_ent_wiki_sm
python -m alembic upgrade head
uvicorn main:app --host 0.0.0.0 --port 8000 --reload

# 2. Celery Worker (separate terminal)
cd v3/backend
celery -A app.core.celery_app.celery worker --loglevel=info

# 3. Frontend (separate terminal)
cd v3/frontend
npm ci
npm run dev
```

### Environment Variables

| Variable | Description | Default |
|---|---|---|
| `DATABASE_URL` | PostgreSQL 15 connection URI | `postgresql://ciphera:ciphera_password@postgres:5432/ciphera_db` |
| `CELERY_BROKER_URL` | Redis 7 broker URI for async redaction jobs | `redis://redis:6379/0` |
| `CELERY_RESULT_BACKEND` | Redis 7 result backend URI | `redis://redis:6379/0` |
| `SECRET_KEY` | JWT signing secret (enforced in production) | Generate with `openssl rand -hex 32` |
| `ENV` | Runtime environment (`development` or `production`) | `development` |
| `MAX_UPLOAD_SIZE_BYTES` | Maximum upload file size in bytes | `26214400` (25 MB) |
| `STORAGE_BACKEND` | Artifact storage driver (`local` or `s3`) | `local` |
| `CORS_ORIGINS` | Comma-separated allowed frontend origins | `http://localhost:3000` |
| `NEXT_PUBLIC_API_URL` | Backend base URL baked into frontend build | `http://localhost:8000` |

---

## REST API

Workspace routes authenticate via Bearer JWT (`Authorization: Bearer <token>`). Programmatic integrations authenticate via `X-API-Key: ck_live_...` generated under **Settings -> API Keys**.

### Workspace Document Pipeline

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/v3/documents/upload` | Validate magic bytes, parse canonical blocks, detect & score entities (`org_id`, `mode`, `threshold`) |
| `GET` | `/api/v3/documents/{id}/canonical` | Retrieve canonical blocks, layout bounding boxes, and page metadata |
| `GET` | `/api/v3/documents/{id}/entities` | Retrieve detected entities, confidence scores, and review statuses |
| `PUT` | `/api/v3/documents/{id}/entities` | Save human review approvals, rejections, and per-entity `action` (`replace` / `mask` / `blackout`) |
| `POST` | `/api/v3/documents/{id}/redact` | Synchronously excise, run 4-layer verification, fire webhooks, and stream redacted artifact |
| `POST` | `/api/v3/documents/{id}/redact/async` | Enqueue background redaction job onto Celery worker |
| `GET` | `/api/v3/documents/redact/jobs/{job_id}` | Poll job state (`QUEUED`, `PROCESSING`, `COMPLETED`, `REVIEW_REQUIRED`, `FAILED`) |
| `GET` | `/api/v3/documents/redact/jobs/{job_id}/download` | Stream verified artifact (blocks with `422` if `REVIEW_REQUIRED` or `403` if unverified) |

### Public API & Language Endpoints

```bash
# Redact raw text using an API key
curl -X POST http://localhost:8000/api/v3/public/redact \
  -H "X-API-Key: ck_live_..." \
  -H "Content-Type: application/json" \
  -d '{"text": "Aadhaar: 4532 8812 9901, PAN: ABCPD1234E"}'
```

- `POST /api/v3/public/analyze`: Entity detection without modification.
- `POST /api/v3/synthesize`: Replace PII with structurally valid synthetic Indian identifiers.
- `POST /api/v3/classify`: Auto-detect document category and PII risk profile.
- `POST /api/v3/analyze-hindi` & `POST /api/v3/analyze-mixed`: Dedicated Devanagari and bilingual Hindi+English detection pipelines.

### Webhooks & Rate Limiting

- Manage webhook endpoints in **Settings -> Webhooks** (`/api/v3/webhooks/register`, `/list`, `/{id}/test`, `/{id}/deliveries`).
- Both `/api/v3/public/redact` and workspace document redactions emit `redaction.complete` events with entity counts and processing latency.
- Public API responses include `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `X-RateLimit-Reset` headers (default `60` RPM per key, configurable at key creation).

---

## Supported Identifiers

### Indian PII

| Identifier | Validation Method | Example |
|---|---|---|
| **Aadhaar** | 12-digit format + Verhoeff-D5 checksum + fuzzy OCR recovery | `4532 8812 9901` |
| **PAN** | 10-char `[A-Z]{5}[0-9]{4}[A-Z]` structure + fuzzy OCR recovery | `ABCPD1234E` |
| **GSTIN** | 15-char state code + embedded PAN + check digit | `27AADCB2230M1ZP` |
| **IFSC** | 4-char bank code + `0` + 6-char branch identifier | `SBIN0001234` |
| **Voter ID (EPIC)** | State/constituency prefix + numeric serial | `ABC1234567` |
| **Passport / Driving Licence / Vehicle Reg** | Structural regex + contextual gating | `MH12AB1234` |
| **UPI ID / Bank Account / PIN Code** | Pattern + surrounding context verification | `user@upi` |

### Global PII

Person names (English and Hindi Devanagari), international and Indian phone numbers, email addresses, dates of birth, general dates, credit/debit cards, SSN/TIN, URLs, and IPv4/IPv6 addresses.

---

## Compliance and Security Controls

### Regulatory Alignment

- **DPDP Act 2023**: Purpose-limited local processing (Section 4), explicit user-initiated redaction (Section 6), and on-premise data residency (Section 17).
- **GDPR Article 25 & 32**: Privacy by design and default with zero third-party cloud transmission risk.
- **Audit Trail (`/api/v3/audit/*`)**: Every redaction run logs document hashes, entity counts, confidence thresholds, and verification outcomes in PostgreSQL, exportable as PDF or CSV.

### Hardening Built Into the Stack

- **Magic-Byte File Signature Checks**: Upload endpoints verify PDF (`%PDF-`), PNG, JPEG, and DOCX (`PK`) file headers before parsing.
- **Path-Traversal & Symlink Containment**: Local artifact downloads resolve canonical paths via `os.path.realpath` and `O_NOFOLLOW` / reparse-point checks to keep reads strictly inside the `redacted/` directory.
- **IDOR Enforcement**: Every document, entity, and job route enforces organization membership or owner matching before returning metadata or artifacts.
- **Security Headers Middleware**: Enforces `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, and `Content-Security-Policy` on every API response.

---

<div align="center">

*Zero external data egress. Built to survive `Ctrl+A`, `Ctrl+C`.*

</div>

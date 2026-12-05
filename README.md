# ECHO NEXUS — Proactive Organizational Intelligence

> **Never solve the same problem twice.**

ECHO NEXUS transforms scattered postmortems, architecture decision records (ADRs), specifications, and meeting notes into a workspace-isolated, searchable organizational memory with proactive cross-project **Smart Discoveries** (Echo Radar) and decision **Conflict Alerts** (Echo Guardian).

---

## Architecture Overview

- **Frontend:** React 19, TypeScript, Tailwind CSS v4 (Light theme default + optional Dark mode), Lucide Icons, React Flow (`@xyflow/react`)
- **Backend:** Single full-stack Express server (`server.ts`) serving Vite in development and `dist/` in production, binding to `0.0.0.0:$PORT`
- **AI & Embeddings (Dual-Provider Architecture):**
  - **Google Gemini** (`@google/genai`): Document analysis (`summary`, `keyPoints`, `suggestedQuestions`, decisions, problems/solutions), semantic embeddings (`gemini-embedding-2` at 768d), RAG Q&A (`Ask AI`), Employee Onboarding Summary, and initial discovery retrieval.
  - **Adaption AI** (`https://api.prod.adaptionlabs.ai/api/v1`): Stateless relevance review (`store: false`, `agentic_memory: false`) for Smart Discoveries, live model verification (`/models`), and runtime health/test checks.
- **Persistence & Auth:** Firebase Authentication (**Email/Password + Email Verification + Google Sign-In**) and Cloud Firestore (`workspaces/{workspaceId}/*` subcollections with hardened `firestore.rules`)

### Key Server Endpoints
- `GET /api/health` — Service status & active configured Gemini and Adaption AI models (no secrets exposed)
- `GET /api/ai/status` — Authenticated live Gemini & Adaption AI readiness snapshot
- `POST /api/ai/test-connection` — Authenticated live connectivity test for Gemini and Adaption AI
- `GET /api/dashboard?workspaceId=...` — Workspace counts, recent docs, discoveries, and activities
- `POST /api/onboarding/summary` — Generates an employee onboarding guide with verified document citations
- `POST /api/documents/upload` — PDF/TXT/MD parsing, SHA-256 duplicate detection, Gemini extraction & embeddings, Smart Discoveries scan, and Conflict Alert checks
- `POST /api/ask` — Follow-up query resolution, cosine-similarity retrieval, XML prompt-injection defense, and server-verified citation grounding
- `GET|POST /api/radar` — Smart Discoveries retrieval & on-demand document scan (Gemini + Adaption AI)
- `GET /api/decisions` — Decision History + Conflict Alerts
- `GET /api/connections` — Knowledge Map nodes and edges
- `GET|POST /api/user/preferences` — Theme & notification preference persistence fallback

---

## Local Verification & Testing

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment variables:**
   Copy `.env.example` to `.env` and set server-side secrets (never commit `.env` or any service account JSON):
   - `GEMINI_API_KEY` — Google Gemini API key
   - `ADAPTION_API_KEY` — Adaption AI API key
   - `ADAPTION_MODEL` — Optional model override (auto-resolves from `/models` if omitted)
   - `ADAPTION_ENABLED=true`
   - `ADAPTION_BASE_URL=https://api.prod.adaptionlabs.ai/api/v1`

   If verifying Firebase locally with ADC, authenticate with:
   ```bash
   gcloud auth application-default login
   ```
3. **Run typecheck, Firestore rules audit, tests, and production build:**
   ```bash
   npm run lint
   npx eslint firestore.rules
   npm test
   npm run build
   ```
4. **Start local dev server:**
   ```bash
   npm run dev
   ```

---

## Firebase Authentication & Security Rules Setup

1. Open **Firebase Console -> Authentication -> Sign-in method** and ensure both **Email/Password** and **Google** providers are enabled.
2. Add your local/Cloud Run domain under **Authentication -> Settings -> Authorized domains**.
3. Deploy `firestore.rules` (which requires `email_verified == true` for all workspace operations):
   ```bash
   firebase deploy --only firestore:rules
   ```

---

## Google Cloud Run Deployment Guide

### 1. Enable Required Google Cloud APIs
```bash
export PROJECT_ID="<YOUR_GCP_PROJECT_ID>"
export REGION="us-central1"

gcloud config set project "$PROJECT_ID"
gcloud services enable \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com \
  secretmanager.googleapis.com \
  firestore.googleapis.com
```

### 2. Store API Keys in Secret Manager & Grant Runtime Access
```bash
printf "%s" "<YOUR_GEMINI_API_KEY>" | \
  gcloud secrets create GEMINI_API_KEY --data-file=- || \
  printf "%s" "<YOUR_GEMINI_API_KEY>" | \
  gcloud secrets versions add GEMINI_API_KEY --data-file=-

printf "%s" "<YOUR_ADAPTION_API_KEY>" | \
  gcloud secrets create ADAPTION_API_KEY --data-file=- || \
  printf "%s" "<YOUR_ADAPTION_API_KEY>" | \
  gcloud secrets versions add ADAPTION_API_KEY --data-file=-

PROJECT_NUMBER=$(gcloud projects describe "$PROJECT_ID" --format="value(projectNumber)")
RUNTIME_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"

for SECRET_NAME in GEMINI_API_KEY ADAPTION_API_KEY; do
  gcloud secrets add-iam-policy-binding "$SECRET_NAME" \
    --member="serviceAccount:${RUNTIME_SA}" \
    --role="roles/secretmanager.secretAccessor"
done
```

### 3. Deploy to Cloud Run
```bash
gcloud run deploy echo-nexus \
  --source . \
  --region "$REGION" \
  --platform managed \
  --allow-unauthenticated \
  --port 8080 \
  --cpu 1 \
  --memory 1Gi \
  --min-instances 0 \
  --max-instances 5 \
  --concurrency 40 \
  --timeout 120s \
  --set-env-vars "NODE_ENV=production,ADAPTION_ENABLED=true,ADAPTION_BASE_URL=https://api.prod.adaptionlabs.ai/api/v1" \
  --set-secrets "GEMINI_API_KEY=GEMINI_API_KEY:latest,ADAPTION_API_KEY=ADAPTION_API_KEY:latest"
```

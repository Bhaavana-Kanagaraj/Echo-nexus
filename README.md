# ECHO NEXUS — Proactive Organizational Intelligence

> **Never solve the same problem twice.**

ECHO NEXUS transforms scattered postmortems, architecture decision records (ADRs), specifications, and meeting transcripts into a workspace-isolated, searchable organizational memory with proactive cross-project discovery (**Echo Radar**) and decision consistency checks (**Echo Guardian**).

---

## Architecture Overview

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Lucide Icons, React Flow (`@xyflow/react`)
- **Backend:** Single full-stack Express (`server.ts`) serving Vite in development and `dist/` in production, binding to `0.0.0.0:$PORT`
- **AI & Embeddings:** Server-side `@google/genai` SDK (`gemini-4-hydrogen` + `gemini-embedding-2` at 768 dimensions)
- **Persistence & Auth:** Firebase Authentication + Cloud Firestore (`workspaces/{workspaceId}/*` subcollections with hardened `firestore.rules`)

### Key Server Endpoints
- `GET /api/health` — Service status & active configured Gemini models (no secrets exposed)
- `GET /api/dashboard?workspaceId=...` — Real Firestore workspace counts, recent docs, alerts, and activities
- `POST /api/documents/upload` — PDF/TXT/MD parsing, SHA-256 duplicate detection, Gemini extraction & embeddings, Echo Radar scan, and Echo Guardian contradiction detection
- `POST /api/ask` — Follow-up query resolution, cosine-similarity retrieval, XML prompt-injection defense, and server-verified citation grounding
- `GET|POST /api/radar` — Proactive cross-project alert retrieval & on-demand document re-scan
- `GET /api/decisions` — Chronological decisions + Echo Guardian contradiction flags
- `GET /api/connections` — React Flow graph nodes and edges

---

## Local Verification & Testing

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure local environment variables:**
   Copy `.env.example` to `.env` and provide `GEMINI_API_KEY` (never commit `.env` or any service account JSON).
   If verifying Firebase locally with ADC, authenticate with:
   ```bash
   gcloud auth application-default login
   ```
3. **Run typecheck, Firestore rules audit, and tests:**
   ```bash
   npm run lint
   npx eslint firestore.rules
   npm test
   ```
4. **Start local dev server:**
   ```bash
   npm run dev
   ```

---

## GitHub & Google Cloud Run Deployment Guide

### 1. Push Code Safely to GitHub
Verify no secrets or credentials are staged before committing:
```bash
git status
git add .
git commit -m "Implement ECHO NEXUS full-stack Gemini + Firebase organizational memory"
git branch -M main
git remote add origin https://github.com/<YOUR_ORG_OR_USER>/echo-nexus.git
git push -u origin main
```

### 2. Enable Required Google Cloud APIs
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

### 3. Store `GEMINI_API_KEY` in Secret Manager & Grant Runtime Access
```bash
printf "%s" "<YOUR_GEMINI_API_KEY>" | \
  gcloud secrets create GEMINI_API_KEY --data-file=- || \
  printf "%s" "<YOUR_GEMINI_API_KEY>" | \
  gcloud secrets versions add GEMINI_API_KEY --data-file=-

# Grant Cloud Run runtime service account access to read the secret
PROJECT_NUMBER=$(gcloud projects describe "$PROJECT_ID" --format="value(projectNumber)")
RUNTIME_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"

gcloud secrets add-iam-policy-binding GEMINI_API_KEY \
  --member="serviceAccount:${RUNTIME_SA}" \
  --role="roles/secretmanager.secretAccessor"
```

### 4. Deploy to Cloud Run (Single Full-Stack Container)
Use explicit scaling, timeout, and resource limits for cost control:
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
  --set-env-vars "NODE_ENV=production,GEMINI_GENERATION_MODEL=gemini-4-hydrogen,GEMINI_REASONING_MODEL=gemini-4-hydrogen,GEMINI_EMBEDDING_MODEL=gemini-embedding-2,GEMINI_EMBEDDING_DIMENSIONS=768" \
  --set-secrets "GEMINI_API_KEY=GEMINI_API_KEY:latest"
```

### 5. Authorize Cloud Run Domain in Firebase Authentication
1. Retrieve your Cloud Run URL:
   ```bash
   CLOUD_RUN_URL=$(gcloud run services describe echo-nexus --region "$REGION" --format="value(status.url)")
   echo "$CLOUD_RUN_URL"
   ```
2. Open **Firebase Console -> Authentication -> Settings -> Authorized domains** and add the Cloud Run hostname (without `https://`).
3. Verify Google Sign-In is enabled under **Firebase Console -> Authentication -> Sign-in method**.
4. Ensure `firestore.rules` is deployed to your Firebase project:
   ```bash
   firebase deploy --only firestore:rules
   ```

### 6. Live Post-Deploy Verification
```bash
# 1. Verify health endpoint and configured models
curl -s "${CLOUD_RUN_URL}/api/health" | jq .

# 2. Verify unauthenticated requests to protected routes fail closed (401)
curl -i -s "${CLOUD_RUN_URL}/api/dashboard?workspaceId=test"

# 3. Tail Cloud Run logs
gcloud run services logs read echo-nexus --region "$REGION" --limit 50
```

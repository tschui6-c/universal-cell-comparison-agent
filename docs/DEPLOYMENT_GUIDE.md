# UCCA Deployment Guide (Cloud Run + Beginner Self-Hosted Docker)

## 1. Live Managed Cloud Deployment (Google Cloud Starter Tier)

UCCA deploys directly to **Google Cloud Run** (`asia-southeast1`) backed by **Firebase Authentication (Google Sign-In)** and **Cloud Firestore Enterprise (`ucca-db`)**.

### Pre-Deploy Checklist
- [ ] `npm run build` compiles cleanly with zero TypeScript errors
- [ ] `firestore.rules` audited to score >= 4/5 and released to `ucca-db`
- [ ] `npm test` (unit, scientific, SSRF, privacy, metadata isolation) passes 100%
- [ ] `.gcloudignore` excludes `.git/`, `.env*`, `tests/`, `docker/`, `python` virtualenvs while preserving `dist/` and `node_modules/`
- [ ] No secrets or private datasets committed

### Deploy Command (Starter Tier)
```bash
npm run build
npm prune --omit=dev
CLOUDSDK_CORE_INTERACTIVE_UX_STYLE=OFF gcloud alpha run deploy ucca-platform \
  --project="${PROJECT_ID}" \
  --billing-project="${PROJECT_ID}" \
  --source . --no-build --base-image=nodejs22 --run-upload \
  --region=asia-southeast1 --allow-unauthenticated \
  --max=1 --no-cpu-boost \
  --labels=managed-by=antigravity --quiet
```

After deployment, verify all Cloud Run URLs and custom `.cloud.run` domains are registered in Firebase Auth Authorized Domains.

---

## 2. Beginner-Friendly Self-Hosted Installation (Your Computer or Lab Server)

If you want to run the complete **PostgreSQL + Redis + Python FastAPI + Web UI** stack on your own computer or institutional server (for highly sensitive raw data, R/DESeq2 containers, or custom GPU nodes):

### Step 1: Install Docker Desktop (One-Time Setup)
- **Windows / macOS**: Download and install [Docker Desktop](https://www.docker.com/products/docker-desktop/), launch it, and wait until the status says "Engine running".
- **Ubuntu Linux Server**:
  ```bash
  curl -fsSL https://get.docker.com | sh
  sudo usermod -aG docker $USER
  ```

### Step 2: Download This Repository
```bash
git clone https://github.com/tschui6-c/universal-cell-comparison-agent.git
cd universal-cell-comparison-agent
```

### Step 3: Create Your `.env` File
```bash
cp .env.example .env
```
For local testing, defaults work out of the box. For a public or lab server, change `POSTGRES_PASSWORD`, `UCCA_JWT_SECRET`, and `MINIO_ROOT_PASSWORD` to strong random values.

### Step 4: Start the Full Platform in One Command
```bash
docker compose -f docker/docker-compose.yml up --build
```
Docker automatically:
1. Starts **PostgreSQL 16** and runs `sql/migrations/20261231000001_ucca_init.sql` (all 25 tables).
2. Starts **Redis 7** for background scientific job queues.
3. Starts the **Python FastAPI Bioinformatics Backend** (`http://localhost:8000`).
4. Starts the **UCCA Web Platform** (`http://localhost:8080`).

### Step 5: Optional Public HTTPS Setup (Lab / Cloud Server)
To expose your self-hosted server on a domain with automatic Let's Encrypt HTTPS, place Caddy or Nginx in front of port `8080`:
```caddyfile
ucca.your-lab-domain.org {
    reverse_proxy localhost:8080
}
```

---

## 3. Activating Pending External Integrations

| Integration | Required Environment Variables | Notes |
| :--- | :--- | :--- |
| **External Cloud GPU (~USD 100)** | `UCCA_GPU_PROVIDER`, `UCCA_GPU_API_KEY`, `UCCA_GPU_ENDPOINT`, `UCCA_GPU_SKU`, `UCCA_GPU_HOURLY_USD` | Configure only when running image segmentation (Cellpose/StarDist) or deep single-cell models (>100k cells). |
| **S3 / MinIO Object Storage** | `UCCA_STORAGE_DRIVER=s3`, `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | Keeps raw `.h5ad`/`.csv` files completely outside PostgreSQL/Firestore. |
| **External LLM Semantic Helper** | `UCCA_EXT_LLM_PROVIDER`, `UCCA_EXT_LLM_MODEL`, `UCCA_EXT_LLM_API_KEY` | Disabled by default; requires explicit 3-tier Privacy Whitelist approval before any column header metadata leaves the host. |

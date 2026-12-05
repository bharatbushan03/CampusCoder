# Render Backend Deployment via GitHub Actions

This repository deploys the Express backend to Render only. The existing frontend host can remain unchanged; Azure database, blob storage, and communication-service integrations remain supported for this temporary move.

## Render service configuration

The repository root `render.yaml` is the Blueprint for this service. In the Render dashboard, choose **New → Blueprint**, select this repository, and fill the prompted secrets. The Blueprint builds `backend/Dockerfile` with the repository root as the Docker context, checks `GET /health`, and sets production mode:

- `NODE_ENV=production`
- `DATABASE_MODE=supabase`
- `EMAIL_MODE=resend`
- `LLM_PROVIDER=nvidia`

Do not set `PORT`. Render injects it, and the process listens on `0.0.0.0` at that port. Leave Azure and optional email-fallback fields blank when those services are not used. The Blueprint deploys on each commit to the linked branch. Leave `RENDER_API_KEY` and `RENDER_BACKEND_SERVICE_ID` unset while that is on, so GitHub Actions does not start a second deploy for the same commit.

For an existing backend service created by hand, use one of these configurations:

- **Docker runtime (required for HackEval):** set the root directory to the repository root and use `backend/Dockerfile`. The Docker build context must be the repository root so the image can include both `backend/` and `Hackathon-ATS/`. The image serves the Node API on Render's `PORT` and runs the Python evaluator privately on `127.0.0.1:8001`.
- **Node runtime:** not supported for the integrated evaluator because it does not package the Python runtime or Hackathon-ATS dependencies.

Set the backend environment variables in Render's environment settings. The values for Azure should remain the same Azure service credentials, stored as Render secrets so the temporarily hosted backend can access those services:

- Required: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (or `SUPABASE_ANON_KEY`), `SUPABASE_SECRET_KEY` (or `SUPABASE_SERVICE_ROLE_KEY`), `FRONTEND_URL`, `ADMIN_EMAIL`, and `FROM_EMAIL`.
- Email: `RESEND_API_KEY` is primary. `AZURE_COMMUNICATION_CONNECTION_STRING` and `AZURE_EMAIL_SENDER` are optional fallback settings.
- Azure data and files: preserve `AZURE_DB_CONNECTION_STRING` and either `AZURE_STORAGE_CONNECTION_STRING` or `AZURE_STORAGE_SAS_URL` as needed.
- Optional: `REDIS_URL`. Without it, the application uses its in-memory cache.
- HackEval: configure `LLM_PROVIDER` and the matching model credentials. With the default `LLM_PROVIDER=nvidia`, set `NVIDIA_API_KEY`. The evaluator runs inside the backend container and the backend no longer calls a separate hosted ATS. `HACKEVAL_TIMEOUT_MS` defaults to 900000 (15 minutes).
- Do not set a fixed `PORT`; Render supplies it. Set `NODE_ENV=production`.

Azure-backed reads fall back to Supabase when Azure is unavailable; administrative writes are stored in Supabase first and then mirrored to Azure where configured. Azure storage uploads also fall back to Supabase Storage. These fallbacks do not restore data that is unavailable from both providers. Keep all credentials in Render's secret environment settings, never in the repository.

## GitHub Actions deployment

The workflow at `.github/workflows/deploy-backend-render.yml` runs frontend/backend lint, type-checks and builds, frontend unit tests, and backend security tests. Pull requests run verification but never deploy. On pushes to `main`, the deploy job calls the Render API only when both `RENDER_API_KEY` and `RENDER_BACKEND_SERVICE_ID` are set. When either secret is missing, that job skips the API call and finishes successfully, leaving the Blueprint auto-deploy as the trigger.

Add these repository secrets only if GitHub Actions should be the deploy trigger:

- `RENDER_API_KEY`
- `RENDER_BACKEND_SERVICE_ID`

If you add them, turn off the service's automatic Git deploy in Render so each commit is not deployed twice. The workflow triggers the Render API; Render performs the actual build and deploy.

For the existing frontend host, set:

- `BACKEND_INTERNAL_URL` to the Render backend's HTTPS origin.
- `NEXT_PUBLIC_SITE_URL` to the frontend's public HTTPS origin.

On Render, set `FRONTEND_URL` to that same frontend origin. Add any additional frontend origins to `CORS_ALLOWED_ORIGINS`. Never expose Supabase secret keys, Azure connection strings, or the Render API key in frontend variables.

## Temporary Azure rollback

The Azure GitHub Actions workflow remains available through manual `workflow_dispatch`, but no longer deploys on every backend push. To move back to Azure later, restore the Azure workflow's push trigger and update the frontend's backend URL to the Azure API origin.

## Local verification

From the repository root, run:

```powershell
npm ci
npm ci --prefix frontend
npm install --prefix backend
python -m pip install -r Hackathon-ATS/requirements-dev.txt
Set-Location Hackathon-ATS; python -m pytest -q; Set-Location ..
npm run production-check
npm run test:unit
npm run test:backend-unit
npm run test:security
```

The production check runs frontend lint, type-check and build, then backend lint, type-check and build. The Render workflow also installs Python 3.11 dependencies and runs `Hackathon-ATS` tests. The provider-dependent integration checks (HackEval model, Supabase, Azure, Resend, Redis) require valid service credentials and should be tested separately in a non-production environment.

For local evaluation, run the Python API privately on port 8001 from `Hackathon-ATS` (`python -m uvicorn hackeval.api:app --host 127.0.0.1 --port 8001`) and run the backend from `backend`. Configure the LLM provider credentials in `Hackathon-ATS/.env` using `.env.example`; the backend itself reads `backend/.env`. Evaluation history and report downloads are served through staff-only admin endpoints and shown on the hackathon management page.

The manual Azure ZIP deployment workflow is a legacy Node-only deployment and does not include HackEval. Use the Render Docker deployment for the integrated evaluation flow, or update the Azure deployment to build and run the combined container before rolling back.

The security test includes live HTTP checks against both apps. The GitHub Actions workflow starts the freshly built frontend and backend before running it; running `npm run test:security` manually requires those services on ports `3000` and `4000` (or `BACKEND_URL` / `FRONTEND_URL` overrides).

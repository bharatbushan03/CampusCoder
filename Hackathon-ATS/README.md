# Hackathon evaluator

This folder contains the Python evaluation service used internally by CampusCoder's
backend. It accepts a ZIP of PDF, PowerPoint, or text submissions, evaluates each
document against the rubric, and returns structured results and an Excel report.

The CampusCoder backend starts this service alongside its API. Admin and organizer
evaluation and performance views are part of the CampusCoder frontend; this service
does not have a standalone frontend or public-facing deployment.

## Runtime configuration

Install `requirements.txt` in the backend image. Configure the model provider and
credentials in the CampusCoder backend environment:

- `LLM_PROVIDER` and `LLM_MODEL`
- `NVIDIA_API_KEY` for the default NVIDIA provider, or credentials for the selected provider
- `HACKEVAL_ATS_URL` for the internal evaluator URL (defaults to `http://127.0.0.1:8001`)

Submissions and reports are created in the configured `DATA_DIR`. Limits for uploaded
archives, extracted files, and document text are configured with `MAX_ZIP_MB`,
`MAX_UNCOMPRESSED_MB`, `MAX_FILES`, and `MAX_DOC_CHARS`.

## Local checks

Run the evaluator tests from this directory:

```powershell
python -m pip install -r requirements-dev.txt
python -m pytest
```

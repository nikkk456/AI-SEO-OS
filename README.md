# SEO-OS: AI-Powered SEO Operating System

## Phase 1: Website Intelligence Engine

### Quick Start

```bash
# Start all services (API, Worker, PostgreSQL, Redis)
docker compose up --build

# API available at http://localhost:8000
# Health check: GET http://localhost:8000/health
```

### Development (Local)

```bash
# Create virtual environment
python -m venv .venv
source .venv/bin/activate

# Install dependencies
pip install -e ".[dev]"

# Start infrastructure
docker compose up postgres redis -d

# Run database migrations
alembic upgrade head

# Start API server
uvicorn apps.api.main:app --reload

# Start Celery worker (separate terminal)
celery -A apps.worker.celery_app worker --loglevel=info --queues=crawl,extraction,classification
```

### API Usage

```bash
# Submit a website for analysis
curl -X POST http://localhost:8000/api/v1/websites/submit \
  -H "Content-Type: application/json" \
  -d '{"url": "https://example.com"}'

# Get website details
curl http://localhost:8000/api/v1/websites/{website_id}

# Get crawl job status
curl http://localhost:8000/api/v1/websites/{website_id}/crawl-jobs
```

### Architecture

```
apps/api/       → FastAPI application (REST endpoints)
apps/worker/    → Celery workers (async task processing)
core/           → Configuration, database, logging, utilities
modules/        → Business logic (crawling, extraction, classification)
infrastructure/ → External system integrations (browser, LLM, storage)
```

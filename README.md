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

## Local development recipes

### Read the signup OTP without an inbox

Signup emails a 6-digit code (Brevo). Locally you rarely control the mailbox —
and for a made-up demo address the mail goes nowhere at all. The code lives in
**Redis**, not Postgres, so searching the database for it finds nothing.

```bash
# every address with a code waiting right now
docker compose exec redis redis-cli KEYS "otp:code:*"

# the code for one address
docker compose exec redis redis-cli GET "otp:code:demo@example.com"

# how many seconds before it expires (codes last 10 minutes)
docker compose exec redis redis-cli TTL "otp:code:demo@example.com"
```

The code is deliberately **never written to the logs** — only the fact that one
was issued — so `docker compose logs api` will not show it.

Other keys for the same address, useful when a flow gets stuck:

| Key | Meaning | When to delete it |
|---|---|---|
| `otp:code:<email>` | the active code | — |
| `otp:cooldown:<email>` | resend cooldown | "Please wait Ns before requesting a new code" |
| `otp:attempts:<email>` | wrong-code counter | locked out after too many wrong tries |
| `otp:verified:<email>` | this address passed OTP, so `/register` will accept it | to force re-verification |

```bash
# stop the resend cooldown nagging during testing
docker compose exec redis redis-cli DEL "otp:cooldown:demo@example.com"

# skip the email step entirely: mark an address verified for 10 minutes,
# then POST /api/v1/auth/register as usual
docker compose exec redis redis-cli SET "otp:verified:demo@example.com" 1 EX 600
```

On the server, the same commands with the prod compose file:
`docker compose -f docker-compose.prod.yml exec redis redis-cli ...`

### Demo agency logins

```bash
docker compose exec api python scripts/seed_demo_agency.py            # create / reset
docker compose exec api python scripts/seed_demo_agency.py --remove   # delete
```

Creates Brightwave Digital (agency_pro, branding on) with three logins: owner,
strategist, and a client viewer for the read-only portal.

### Razorpay webhooks

**What the handler listens for** (`/api/v1/billing/webhook`):

| Event | Why it matters |
|---|---|
| `subscription.activated` | first payment — unlocks the account |
| `subscription.charged` | monthly renewal — keeps it unlocked |
| `subscription.halted` | payments failing — marks it past due |
| `subscription.cancelled` | plan ended |
| `subscription.completed` | an add-on's term ended — its extra sites/seats stop counting |
| `order.paid` | a one-off credit top-up lands on the wallet |
| `payment.captured` | same, as a backstop if `order.paid` is missed |

`RAZORPAY_WEBHOOK_SECRET` must match the secret typed into the Razorpay
dashboard. **Empty means every webhook is rejected** — renewals, failures and
add-on expiry are all lost. (`GET /billing/status` reconciles directly with
Razorpay as a safety net, but that only runs when someone opens the app.)

After changing the secret, recreate the containers — `restart` does **not**
re-read `.env`:

```bash
docker compose up -d api worker
```

**Testing webhooks locally.** Razorpay cannot reach `localhost`, so either skip
them in dev (reconciliation covers it) or expose the API through a tunnel:

```bash
cloudflared tunnel --url http://localhost:8000    # or: ngrok http 8000
# then use https://<the-tunnel-host>/api/v1/billing/webhook as the webhook URL
```

To check the handler itself without any tunnel, send a correctly signed event:

```bash
docker compose exec api python - <<'PY'
import hashlib, hmac, json, urllib.request
from core.config import settings
body = json.dumps({"event": "subscription.charged", "payload": {"subscription":
        {"entity": {"id": "sub_XXXXXXXX", "status": "active"}}}}).encode()
req = urllib.request.Request("http://localhost:8000/api/v1/billing/webhook",
                             data=body, method="POST")
req.add_header("Content-Type", "application/json")
req.add_header("X-Razorpay-Event-Id", "evt_local_test_1")
req.add_header("X-Razorpay-Signature",
               hmac.new(settings.razorpay_webhook_secret.encode(), body, hashlib.sha256).hexdigest())
print(urllib.request.urlopen(req).read())
PY
```

Expect `{"status": "ok"}`; the same event id again returns `{"status":
"duplicate"}` (retries are safe), and a wrong signature returns 400.

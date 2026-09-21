from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        # Ignore env vars that aren't fields here (e.g. API_HOST_PORT,
        # POSTGRES_USER/PASSWORD/DB are consumed by docker-compose, not the app).
        # Without this, pydantic-settings rejects them with "extra_forbidden".
        extra="ignore",
        # Allow fields named model_* (model_premium, etc.) without colliding with
        # Pydantic v2's protected "model_" namespace.
        protected_namespaces=(),
    )

    # Application
    app_name: str = "seo-os"
    app_env: str = "development"
    debug: bool = False

    # Database
    database_url: str = "postgresql+asyncpg://seo_user:seo_password@localhost:5432/seo_os"
    database_url_sync: str = "postgresql://seo_user:seo_password@localhost:5432/seo_os"

    # Redis
    redis_url: str = "redis://localhost:6379/0"

    # OpenAI
    openai_api_key: str = ""
    openai_model: str = "gpt-4o-mini"  # legacy default / fallback

    # Tiered AI model strategy (spec Rule 2) — every AI call picks the right tier.
    # premium       — creative, strategic, open-ended judgment (business analysis, gaps, e-e-a-t plan, strategy)
    # structured    — structured output / templates / instruction-following (citability fixes, entity, topical, content plan, funnel)
    # classification — simple classification / routing / short decisions (zero-click, tofu/mofu/bofu, schema type)
    model_premium: str = "gpt-5.4-mini"
    model_structured: str = "gpt-4.1-mini"
    model_classification: str = "gpt-4.1-nano"
    # Article draft generation (gpt-5.4-mini proven to work; upgrade to gpt-4o if quality degrades)
    model_article_draft: str = "gpt-5.4"

    # Embeddings (Topic Registry / identity dedup only — NOT content chunking).
    # text-embedding-3-small is the cheapest viable model; 1536 dims. Embed once
    # at topic/page creation and store — never re-embed on read. (Cost mandate.)
    embedding_model: str = "text-embedding-3-small"
    embedding_dimensions: int = 1536

    # Cost controls (spec Rule 4)
    cache_ttl_days: int = 7
    psi_rate_limit_ms: int = 1000

    # Max tokens per task type (spec Rule 4)
    openai_max_tokens_business_analysis: int = 1500
    openai_max_tokens_strategy: int = 2500
    openai_max_tokens_content_gaps: int = 2500
    openai_max_tokens_eeat: int = 2000
    openai_max_tokens_citability_batch: int = 4000
    openai_max_tokens_entity: int = 2000
    openai_max_tokens_topical: int = 2000
    openai_max_tokens_content_plan: int = 2500
    openai_max_tokens_funnel: int = 2000
    openai_max_tokens_zero_click_batch: int = 1200
    openai_max_tokens_classification_batch: int = 800

    # Auth
    jwt_secret: str = "changeme"
    admin_password: str = "admin_dev_2024"  # DEPRECATED — legacy single-password admin (no longer used for login)

    # ---- Admin panel security (email + password + TOTP, httpOnly cookie) ----
    # The admin session JWT is signed with a SECRET DISTINCT from the user
    # `jwt_secret`, so a leak of the user-signing key can never forge an admin
    # session. MUST be overridden in production with a long random value.
    admin_jwt_secret: str = "changeme_admin_session_secret"
    # Fernet key used to encrypt each admin's TOTP secret at rest in the DB.
    # Generate once with:  python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
    # MUST be set in production; if it ever changes, existing TOTP secrets can no
    # longer be decrypted and every admin must re-enrol.
    admin_totp_enc_key: str = ""
    # Admin session lifetime (idle/absolute) in hours.
    admin_session_hours: int = 2
    # Brute-force lockout: N failed attempts (per email+IP) → lock for M minutes.
    admin_max_login_attempts: int = 5
    admin_lockout_minutes: int = 15
    # Issuer label shown in the user's Authenticator app entry.
    admin_totp_issuer: str = "OPSYRA Admin"

    # Transactional email (Brevo) — OTP verification + welcome mail.
    # brevo_api_key empty => email is a no-op (logged, never sent), so dev
    # signup still works. The sender address MUST be a Brevo-verified sender /
    # authenticated domain (support@opsyra.in) or Brevo rejects the send.
    brevo_api_key: str = ""
    email_sender_name: str = "OPSYRA"
    email_sender_address: str = "support@opsyra.in"
    email_reply_to: str = "support@opsyra.in"
    # Public HTTPS URL of the brand logo shown in emails. Must be reachable by
    # the recipient's mail client (a local/staging URL won't render) — host it
    # on the live site or upload to Brevo's media library and paste that URL.
    # Empty => the email falls back to the text wordmark.
    email_logo_url: str = ""
    # OTP signup verification
    otp_ttl_minutes: int = 10          # how long a code stays valid
    otp_max_attempts: int = 5          # wrong-code tries before the code is burned
    otp_resend_cooldown_seconds: int = 60
    # Verified-email pass: how long a verified email may be used to register
    otp_verified_ttl_minutes: int = 30
    # Public app URL used in email links (welcome mail "open dashboard" CTA).
    # May be configured with or without a trailing path — use `public_origin`
    # when building a link rather than reading this directly.
    app_public_url: str = "http://localhost:5173"

    # Web Push (VAPID) — "your analysis is ready" browser push notifications.
    # Empty keys => push is a no-op (logged, never sent), so signup/dev still
    # work and users just get the email. Generate a keypair once with:
    #     docker compose run --rm api python scripts/gen_vapid_keys.py
    # and paste the printed VAPID_* values into the environment. The PUBLIC key
    # is also served to the browser (GET /api/v1/push/vapid-public-key); the
    # PRIVATE key stays server-side only. `vapid_subject` must be a mailto: URL.
    vapid_public_key: str = ""
    vapid_private_key: str = ""
    vapid_subject: str = "mailto:support@opsyra.in"
    # When true, only business-domain emails may register (free providers blocked).
    enforce_business_email: bool = True

    # DataForSEO
    dataforseo_login: str = ""
    dataforseo_password: str = ""

    # Tavily (web search tool)
    tavily_api_key: str = ""

    # AI Visibility tracker (measured citations, not estimates).
    # Perplexity Sonar is the primary real answer engine — optional; when the
    # key is absent the tracker still runs on OpenAI web search + Tavily.
    perplexity_api_key: str = ""
    perplexity_model: str = "sonar"
    # Gemini with Google Search grounding — the "Google AI answer" probe.
    # NOTE: grounded Gemini calls are the most expensive engine (billed per
    # grounded request); every call passes the BudgetGuard below.
    gemini_api_key: str = ""
    gemini_visibility_model: str = "gemini-2.5-flash"
    # OpenAI web-search-grounded model — the "ChatGPT with browsing" probe.
    #
    # Called through the RESPONSES API with the `web_search` tool, which is the
    # supported path. The old `gpt-4o-mini-search-preview` was deprecated on
    # 2026-04-22 and shut down 2026-07-23; it answered every query with
    # "404 model_not_found" for months while the dashboard just showed the
    # engine as failed, so a quarter of the AI-visibility measurement was
    # silently missing. `_engine_health` now makes that impossible to miss.
    #
    # Why the CHEAPEST model and not a flagship: what we measure is which
    # sources the web_search layer surfaced and whether the customer's site is
    # among them. That retrieval is the same whichever model is paired with it;
    # the model only writes the answer around it. Measured on the same question:
    #   gpt-5.5        6 citations   ~₹95 per 17-question run
    #   gpt-5.6-terra  2 citations   ~₹47
    #   gpt-5.6-luna   6 citations   ~₹18   ← this
    # Fewer citations means fewer chances to detect the customer, i.e. a
    # harsher score for no reason, so terra is the wrong trade at twice the
    # price. Below this the $0.01/call web_search fee dominates anyway (~83%
    # of the cost here), so going cheaper still saves nothing.
    model_visibility_search: str = "gpt-5.6-luna"
    # Cost caps: queries per run × engines available = LLM/search calls per run.
    ai_visibility_max_queries: int = 18
    ai_visibility_answer_max_chars: int = 1500
    # HARD cost guards (the engines are paid APIs):
    #  - daily_call_budget: global ceiling on engine calls per UTC day across
    #    ALL websites and engines. When exhausted, remaining calls are skipped
    #    and recorded as budget_exhausted — never silently billed.
    #  - org_daily_call_budget: the same ceiling PER ORGANIZATION, so one
    #    agency sweeping its 25 client sites cannot drain the global pool and
    #    leave every other customer's checks unrun.
    #  - min_hours_between_runs: per-website cooldown; the API refuses to
    #    queue a new run before it elapses (weekly beat is unaffected).
    #
    # The arithmetic that matters: ONE run = max_queries × live engines. At 18
    # queries and 4 engines that is 72 calls, so the old global ceiling of 150
    # was two site-runs a day for the ENTIRE product — the third site of the
    # day silently recorded every engine as unavailable. Sized instead for a
    # weekly sweep burst: ~28 site-runs in a day globally, ~5 per organization.
    ai_visibility_daily_call_budget: int = 2000
    ai_visibility_org_daily_call_budget: int = 400
    ai_visibility_min_hours_between_runs: int = 12

    # Google Search Console OAuth 2.0
    google_client_id: str = ""
    google_client_secret: str = ""
    google_redirect_uri: str = "http://localhost:8000/api/v1/gsc/callback"

    # Razorpay payments (Subscriptions) — paywalled signup.
    # Test mode works immediately with rzp_test_* keys (no KYC); going live is an
    # env-only swap to rzp_live_* keys + live plan ids + live webhook secret.
    #  - razorpay_mode: "test" | "live" (informational; the keys decide the env)
    #  - razorpay_key_id / _key_secret: API credentials used by the SDK + checkout
    #  - razorpay_webhook_secret: HMAC secret to verify POST /billing/webhook bodies
    # Plan ids are created once in the Razorpay dashboard and pasted here. An
    # empty plan id means that tier/period is not yet sellable.
    #
    # IMPORTANT — GST: displayed prices are EXCLUSIVE of 18% GST, but the Razorpay
    # plan amount IS what gets charged. So each plan amount below must be created
    # GST-INCLUSIVE (gross = base × 1.18). The frontend shows the breakdown
    # (base + 18% GST = total) and the total equals this plan amount. Reference
    # gross amounts to create:
    #   audit          1499 → 1769 /mo
    #   starter        3499 → 4129 /mo   |  annual 33588 → 39634 /yr
    #   pro (Growth)   8499 → 10029 /mo  |  annual 81588 → 96274 /yr
    #
    # Naming: the internal tier ids stay `pro`/`agency`; the public product names
    # are "Growth" (pro) and "PRO" (agency). The agency tier is CUSTOM-priced and
    # sold via the contact form, so its plan ids are optional (no self-serve
    # checkout offers it).
    razorpay_mode: str = "test"
    razorpay_key_id: str = ""
    razorpay_key_secret: str = ""
    razorpay_webhook_secret: str = ""
    razorpay_plan_starter_monthly: str = ""
    razorpay_plan_starter_annual: str = ""
    razorpay_plan_pro_monthly: str = ""
    razorpay_plan_pro_annual: str = ""
    razorpay_plan_agency_monthly: str = ""
    razorpay_plan_agency_annual: str = ""
    # Agency slabs (AGENCY_MODE_BUILD_PLAN.md §12). Prices below are EX-GST;
    # the Razorpay plan amount must be the GROSS (base + 18% GST), exactly as
    # the existing plans are configured:
    #   Studio   ₹24,999/mo   ₹19,999/mo billed annually (₹2,39,988/yr)
    #   Agency   ₹49,999/mo   ₹39,999/mo billed annually (₹4,79,988/yr)
    #   Network  ₹99,999/mo   ₹79,999/mo billed annually (₹9,59,988/yr)
    # Only Studio is self-serve; the other two are sold via the contact form, so
    # their plan ids are only needed once a deal is signed.
    razorpay_plan_agency_studio_monthly: str = ""
    razorpay_plan_agency_studio_annual: str = ""
    razorpay_plan_agency_pro_monthly: str = ""
    razorpay_plan_agency_pro_annual: str = ""
    razorpay_plan_agency_network_monthly: str = ""
    razorpay_plan_agency_network_annual: str = ""
    # Recurring add-ons (AGENCY_MODE_BUILD_PLAN.md §12), also GROSS incl. GST:
    #   extra client site  ₹1,999/mo → ₹2,359   |  extra seat ₹1,499/mo → ₹1,769
    # Billed per UNIT via subscription quantity, so one plan covers any number.
    # One-time top-ups (article credits, pitch audits) are Razorpay Orders and
    # need no plan id — the amount is set per purchase.
    razorpay_plan_addon_site_monthly: str = ""
    razorpay_plan_addon_seat_monthly: str = ""
    # Freemium "Audit" tier — a single ₹1499/mo (gross ₹1769 incl. GST) plan that
    # opens the full diagnostic dashboard (audit, Zone Matrix, citation gaps, AI
    # Visibility, exports) but NOT generation/roadmap/monitoring. Empty until the
    # plan is created in the Razorpay dashboard.
    razorpay_plan_audit_monthly: str = ""

    # Crawler
    max_concurrent_crawls: int = 5
    max_pages_per_site: int = 500
    # Free-tier crawl cap — the teaser audit only needs a representative sample,
    # and crawling/analysing a free signup's whole site is wasted spend. Paid
    # tiers use max_pages_per_site.
    free_tier_max_pages: int = 30
    crawl_delay_seconds: float = 1.0
    request_timeout_seconds: int = 30

    @property
    def public_origin(self) -> str:
        """Scheme + host of the public app, with any path stripped.

        `APP_PUBLIC_URL` is configured inconsistently in practice — an origin in
        production (`https://opsyra.in`) but `http://localhost:5173/dashboard`
        in development. Appending a route to the raw value therefore produced
        broken links in dev (`/dashboard/invite`, and `/dashboard/dashboard` in
        the completion email). Build every link from this instead.
        """
        from urllib.parse import urlparse

        parsed = urlparse((self.app_public_url or "").strip())
        if parsed.scheme and parsed.netloc:
            return f"{parsed.scheme}://{parsed.netloc}"
        return (self.app_public_url or "").rstrip("/")


settings = Settings()

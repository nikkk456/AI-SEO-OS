from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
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
    admin_password: str = "admin_dev_2024"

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
    # OpenAI web-search-enabled model — the "ChatGPT with browsing" probe.
    model_visibility_search: str = "gpt-4o-mini-search-preview"
    # Cost caps: queries per run × engines available = LLM/search calls per run.
    ai_visibility_max_queries: int = 18
    ai_visibility_answer_max_chars: int = 1500
    # HARD cost guards (the engines are paid APIs):
    #  - daily_call_budget: global ceiling on engine calls per UTC day across
    #    ALL websites and engines. When exhausted, remaining calls are skipped
    #    and recorded as budget_exhausted — never silently billed.
    #  - min_hours_between_runs: per-website cooldown; the API refuses to
    #    queue a new run before it elapses (weekly beat is unaffected).
    ai_visibility_daily_call_budget: int = 150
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
    # Plan ids are created once in the Razorpay dashboard (3 tiers × monthly/annual)
    # and pasted here. An empty plan id means that tier/period is not yet sellable.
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
    # Freemium "Audit Unlock" tier — a single ₹1999/mo plan that opens the full
    # diagnostic dashboard (audit, Zone Matrix, citation gaps, AI Visibility,
    # exports) but NOT generation/roadmap/monitoring. Empty until the plan is
    # created in the Razorpay dashboard.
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


settings = Settings()

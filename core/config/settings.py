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
    model_article_draft: str = "gpt-5.4-mini"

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

    # Google Search Console OAuth 2.0
    google_client_id: str = ""
    google_client_secret: str = ""
    google_redirect_uri: str = "http://localhost:8000/api/v1/gsc/callback"

    # Crawler
    max_concurrent_crawls: int = 5
    max_pages_per_site: int = 500
    crawl_delay_seconds: float = 1.0
    request_timeout_seconds: int = 30


settings = Settings()

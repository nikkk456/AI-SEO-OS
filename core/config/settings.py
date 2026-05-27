from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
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
    openai_model: str = "gpt-4o-mini"

    # Gemini
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"

    # Auth
    jwt_secret: str = "changeme"
    admin_password: str = "admin_dev_2024"

    # DataForSEO
    dataforseo_login: str = ""
    dataforseo_password: str = ""

    # Tavily (web search tool)
    tavily_api_key: str = ""

    # Google PageSpeed Insights (optional — PSI audit skipped if empty)
    google_psi_api_key: str = ""

    # Crawler
    max_concurrent_crawls: int = 5
    max_pages_per_site: int = 500
    crawl_delay_seconds: float = 1.0
    request_timeout_seconds: int = 30


settings = Settings()

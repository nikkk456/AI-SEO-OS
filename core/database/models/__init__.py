from core.database.models.user import User
from core.database.models.website import Website
from core.database.models.crawl_job import CrawlJob, CrawlStatus
from core.database.models.page import Page, PageStatus
from core.database.models.crawl_error import CrawlError
from core.database.models.business_understanding import BusinessUnderstanding
from core.database.models.entity import Entity
from core.database.models.topic import Topic
from core.database.models.page_topic import PageTopic

# Phase 3 models
from core.database.models.topical_authority_score import TopicalAuthorityScore
from core.database.models.content_gap import ContentGap
from core.database.models.seo_recommendation import SeoRecommendation
from core.database.models.internal_link_suggestion import InternalLinkSuggestion
from core.database.models.content_refresh_recommendation import ContentRefreshRecommendation
from core.database.models.content_plan import ContentPlan

# Audit models
from core.database.models.seo_audit import PageAuditResult, WebsiteSeoAuditSummary

__all__ = [
    # Auth
    "User",
    # Phase 1 & 2
    "Website",
    "CrawlJob",
    "CrawlStatus",
    "Page",
    "PageStatus",
    "CrawlError",
    "BusinessUnderstanding",
    "Entity",
    "Topic",
    "PageTopic",
    # Phase 3
    "TopicalAuthorityScore",
    "ContentGap",
    "SeoRecommendation",
    "InternalLinkSuggestion",
    "ContentRefreshRecommendation",
    "ContentPlan",
    # Audit
    "PageAuditResult",
    "WebsiteSeoAuditSummary",
]

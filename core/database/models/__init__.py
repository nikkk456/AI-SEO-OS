from core.database.models.user import User
from core.database.models.organization import (
    Organization,
    OrgMember,
    Client,
    OrgInvitation,
    OrgUsageCounter,
    ROLE_OWNER,
    ROLE_ADMIN,
    ROLE_STRATEGIST,
    ROLE_CLIENT_VIEWER,
    ALL_ROLES,
    STAFF_ROLES,
    KIND_PERSONAL,
    KIND_AGENCY,
)
from core.database.models.org_addon import (
    OrgAddon,
    OrgCreditWallet,
    OrgCreditPurchase,
    ADDON_EXTRA_SEATS,
    ADDON_EXTRA_SITES,
    ADDON_LIVE_STATES,
    ALL_ADDON_KINDS,
)
from core.database.models.admin_user import AdminUser, AdminLoginLog
from core.database.models.subscription import Subscription, PaymentEvent
from core.database.models.promo import Coupon, PromoBanner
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

# AI Readiness models (v2 — AEO/GEO)
from core.database.models.eeat_score import EEATScore
from core.database.models.analysis_snapshot import AnalysisSnapshot, SnapshotType
from core.database.models.entity_optimization_plan import EntityOptimizationPlan
from core.database.models.strategic_content_gaps import StrategicContentGaps
from core.database.models.funnel_risk_report import FunnelRiskReport
from core.database.models.gsc_keyword_snapshot import GscKeywordSnapshot
from core.database.models.article_draft import ArticleDraft
from core.database.models.article_performance import ArticlePerformance
from core.database.models.content_calendar_item import ContentCalendarItem
from core.database.models.page_restructure import PageRestructure
from core.database.models.competitor_gap_analysis import CompetitorGapAnalysis

# AI Visibility tracker (measured citations)
from core.database.models.ai_visibility import (
    AIVisibilityQuery,
    AIVisibilityRun,
    AIVisibilityResult,
)

# Pipeline stage tracking (onboarding loader / auto-chain dedupe)
from core.database.models.pipeline_run import (
    PipelineRun,
    PIPELINE_STAGES,
    DONE_STATUSES,
)

# Web Push subscriptions (analysis-complete notifications)
from core.database.models.push_subscription import PushSubscription

__all__ = [
    # Auth
    "User",
    # Organizations (agency mode)
    "Organization",
    "OrgMember",
    "Client",
    "OrgInvitation",
    "OrgUsageCounter",
    "OrgAddon",
    "OrgCreditWallet",
    "OrgCreditPurchase",
    "ADDON_EXTRA_SITES",
    "ADDON_EXTRA_SEATS",
    "ADDON_LIVE_STATES",
    "ALL_ADDON_KINDS",
    "ROLE_OWNER",
    "ROLE_ADMIN",
    "ROLE_STRATEGIST",
    "ROLE_CLIENT_VIEWER",
    "ALL_ROLES",
    "STAFF_ROLES",
    "KIND_PERSONAL",
    "KIND_AGENCY",
    "AdminUser",
    "AdminLoginLog",
    # Billing
    "Subscription",
    "PaymentEvent",
    # Promotions
    "Coupon",
    "PromoBanner",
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
    # AI Readiness (v2)
    "EEATScore",
    "AnalysisSnapshot",
    "SnapshotType",
    "EntityOptimizationPlan",
    "StrategicContentGaps",
    "FunnelRiskReport",
    "GscKeywordSnapshot",
    "ArticleDraft",
    "ArticlePerformance",
    "ContentCalendarItem",
    "PageRestructure",
    "CompetitorGapAnalysis",
    # AI Visibility tracker
    "AIVisibilityQuery",
    "AIVisibilityRun",
    "AIVisibilityResult",
    # Pipeline stage tracking
    "PipelineRun",
    "PIPELINE_STAGES",
    "DONE_STATUSES",
    # Web Push
    "PushSubscription",
]

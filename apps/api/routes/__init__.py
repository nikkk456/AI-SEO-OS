from fastapi import APIRouter

from apps.api.routes.admin import router as admin_router, public_router as settings_public_router
from apps.api.routes.admin_website import router as admin_website_router
from apps.api.routes.admin_promo import router as admin_promo_router, public_router as promo_public_router
from apps.api.routes.agency import router as agency_router, public_router as branding_public_router
from apps.api.routes.agency_billing import router as agency_billing_router
from apps.api.routes.auth import router as auth_router
from apps.api.routes.billing import router as billing_router
from apps.api.routes.health import router as health_router
from apps.api.routes.websites import router as websites_router
from apps.api.routes.strategy import router as strategy_router
from apps.api.routes.ai_readiness import router as ai_readiness_router
from apps.api.routes.entity_optimization import router as entity_optimization_router
from apps.api.routes.gsc import router as gsc_router
from apps.api.routes.content_generation import router as content_generation_router
from apps.api.routes.content_calendar import router as content_calendar_router
from apps.api.routes.page_restructure import router as page_restructure_router
from apps.api.routes.ai_visibility import router as ai_visibility_router
from apps.api.routes.reports import router as reports_router
from apps.api.routes.push import router as push_router
from apps.api.routes.contact import router as contact_router

router = APIRouter()
router.include_router(admin_router)
router.include_router(admin_website_router)
router.include_router(admin_promo_router)
router.include_router(settings_public_router)
router.include_router(promo_public_router)
router.include_router(auth_router)
router.include_router(agency_router)
router.include_router(agency_billing_router)
router.include_router(branding_public_router)
router.include_router(billing_router)
router.include_router(health_router, tags=["health"])
router.include_router(websites_router, prefix="/api/v1/websites", tags=["websites"])
router.include_router(strategy_router, prefix="/api/v1/websites", tags=["phase3"])
router.include_router(ai_readiness_router, prefix="/api/v1/websites", tags=["ai-readiness"])
router.include_router(entity_optimization_router, prefix="/api/v1/websites", tags=["entity-optimization"])
router.include_router(ai_visibility_router, prefix="/api/v1/websites", tags=["ai-visibility"])
router.include_router(reports_router, prefix="/api/v1/websites", tags=["reports"])
router.include_router(gsc_router)
router.include_router(content_generation_router)
router.include_router(content_calendar_router)
router.include_router(page_restructure_router)
router.include_router(push_router)
router.include_router(contact_router)

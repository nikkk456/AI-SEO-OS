from fastapi import APIRouter

from apps.api.routes.admin import router as admin_router
from apps.api.routes.auth import router as auth_router
from apps.api.routes.health import router as health_router
from apps.api.routes.websites import router as websites_router
from apps.api.routes.strategy import router as strategy_router
from apps.api.routes.ai_readiness import router as ai_readiness_router
from apps.api.routes.entity_optimization import router as entity_optimization_router

router = APIRouter()
router.include_router(admin_router)
router.include_router(auth_router)
router.include_router(health_router, tags=["health"])
router.include_router(websites_router, prefix="/api/v1/websites", tags=["websites"])
router.include_router(strategy_router, prefix="/api/v1/websites", tags=["phase3"])
router.include_router(ai_readiness_router, prefix="/api/v1/websites", tags=["ai-readiness"])
router.include_router(entity_optimization_router, prefix="/api/v1/websites", tags=["entity-optimization"])

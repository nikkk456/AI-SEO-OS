from fastapi import APIRouter

from apps.api.routes.auth import router as auth_router
from apps.api.routes.health import router as health_router
from apps.api.routes.websites import router as websites_router
from apps.api.routes.strategy import router as strategy_router

router = APIRouter()
router.include_router(auth_router)
router.include_router(health_router, tags=["health"])
router.include_router(websites_router, prefix="/api/v1/websites", tags=["websites"])
router.include_router(strategy_router, prefix="/api/v1/websites", tags=["phase3"])

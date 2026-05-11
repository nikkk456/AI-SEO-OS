from fastapi import APIRouter

from apps.api.routes.health import router as health_router
from apps.api.routes.websites import router as websites_router

router = APIRouter()
router.include_router(health_router, tags=["health"])
router.include_router(websites_router, prefix="/api/v1/websites", tags=["websites"])

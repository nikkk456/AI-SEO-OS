import uuid
from datetime import datetime

from pydantic import BaseModel, HttpUrl


class WebsiteSubmitRequest(BaseModel):
    url: HttpUrl


class WebsiteResponse(BaseModel):
    id: uuid.UUID
    domain: str
    root_url: str
    created_at: datetime

    model_config = {"from_attributes": True}


class CrawlJobResponse(BaseModel):
    id: uuid.UUID
    website_id: uuid.UUID
    status: str
    total_pages_found: int
    total_pages_crawled: int
    created_at: datetime

    model_config = {"from_attributes": True}


class WebsiteSubmitResponse(BaseModel):
    website: WebsiteResponse
    crawl_job: CrawlJobResponse
    message: str

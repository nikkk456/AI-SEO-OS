from apps.worker.celery_app import celery_app
from core.logging import get_logger

logger = get_logger(__name__)


@celery_app.task(name="apps.worker.tasks.crawl.start_crawl_job", bind=True, max_retries=3)
def start_crawl_job(self, crawl_job_id: str, website_id: str, root_url: str,
                    max_pages: int | None = None) -> dict:
    """
    Main crawl orchestrator task.

    Steps:
    1. Update crawl job status to IN_PROGRESS
    2. Fetch and parse robots.txt
    3. Discover URLs from sitemap.xml
    4. BFS crawl from root URL
    5. For each page: fetch, extract, classify
    6. Update crawl job status to COMPLETED
    """
    from modules.crawling.orchestrator import CrawlOrchestrator

    logger.info(
        "Starting crawl job",
        crawl_job_id=crawl_job_id,
        website_id=website_id,
        root_url=root_url,
    )

    try:
        orchestrator = CrawlOrchestrator(
            crawl_job_id=crawl_job_id,
            website_id=website_id,
            root_url=root_url,
            max_pages=max_pages,
        )
        result = orchestrator.run()
        logger.info("Crawl job completed", crawl_job_id=crawl_job_id, result=result)

        # Auto-trigger analysis pipeline after successful crawl. trigger_stage
        # marks pipeline_runs(analysis)=queued first, so API guards (/resume)
        # can see the chain is already moving and won't double-queue it.
        from apps.worker.pipeline_state import trigger_stage
        trigger_stage(None, website_id, "analysis")

        return result
    except Exception as exc:
        logger.error("Crawl job failed", crawl_job_id=crawl_job_id, error=str(exc))
        raise self.retry(exc=exc, countdown=60)

FROM python:3.11-slim

WORKDIR /app

ENV PYTHONPATH=/app

# System dependencies for Playwright, lxml and WeasyPrint (PDF export).
# WeasyPrint needs Pango/Cairo/GDK-Pixbuf + fontconfig at runtime to render
# HTML → PDF; without these the `weasyprint` import raises an OSError.
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libxml2-dev \
    libxslt-dev \
    libffi-dev \
    libpango-1.0-0 \
    libpangocairo-1.0-0 \
    libgdk-pixbuf-2.0-0 \
    libcairo2 \
    libffi8 \
    fonts-dejavu-core \
    fonts-liberation \
    && rm -rf /var/lib/apt/lists/*

# Install Python dependencies
COPY pyproject.toml .
RUN pip install --no-cache-dir .

# Install Playwright browsers
RUN playwright install --with-deps chromium

# Copy application code
COPY . .

# Default command (overridden by docker-compose)
CMD ["uvicorn", "apps.api.main:app", "--host", "0.0.0.0", "--port", "8000"]

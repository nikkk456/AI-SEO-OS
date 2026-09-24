#!/usr/bin/env sh
# Run the test suite inside the API container.
#
#   ./scripts/run_tests.sh                 # everything
#   ./scripts/run_tests.sh tests/test_tenant_isolation.py -k cross_tenant
#
# The runtime image is built from the prod dependency set, so the dev-only test
# tooling is installed on demand here rather than baked into the image.
set -e

docker compose exec -T api sh -c '
  python -c "import pytest" 2>/dev/null ||
    pip install --no-cache-dir -q pytest pytest-asyncio
  exec pytest "$@"
' _ "${@:-tests}"

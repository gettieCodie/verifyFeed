# VerifyFeed API + analysis worker image (same image, different commands).
# Build context: repository root.
FROM python:3.12-slim AS base

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    DEMO_SCENARIOS_PATH=/app/packages/contracts/demo-scenarios.json \n    PLANS_PATH=/app/packages/contracts/plans.json

# ffmpeg: video probing / audio decoding. libsndfile1: librosa/soundfile.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg libsndfile1 \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY services/analysis/ services/analysis/
COPY apps/api/ apps/api/
COPY packages/contracts/demo-scenarios.json packages/contracts/plans.json packages/contracts/
COPY infrastructure/migrations/ infrastructure/migrations/

# ML extras (torch/transformers) are large; opt in with --build-arg INSTALL_ML=1.
ARG INSTALL_ML=0
RUN pip install "./services/analysis[audio]" ./apps/api \
 && if [ "$INSTALL_ML" = "1" ]; then pip install "./services/analysis[ml]"; fi

RUN useradd --create-home --uid 10001 verifyfeed
USER verifyfeed

EXPOSE 8000
CMD ["sh", "-c", "alembic -c infrastructure/migrations/alembic.ini upgrade head && uvicorn verifyfeed_api.main:app --host 0.0.0.0 --port 8000 --proxy-headers"]

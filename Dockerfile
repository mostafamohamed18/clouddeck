# syntax=docker/dockerfile:1
# CloudDeck container image (multi-arch: linux/amd64, linux/arm64).
#   docker buildx build --platform linux/amd64,linux/arm64 -t clouddeck:dev .
# The web UI is built once on the build platform; the Python image is per target arch.

FROM --platform=$BUILDPLATFORM node:22-bookworm-slim AS ui
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN mkdir -p ../backend/clouddeck && npm run build

FROM python:3.13-slim-bookworm AS wheel
WORKDIR /src
COPY backend/ backend/
COPY LICENSE README.md ./
COPY --from=ui /src/backend/clouddeck/static backend/clouddeck/static
RUN pip install --no-cache-dir build \
 && python -m build --wheel --outdir /wheels backend

FROM python:3.13-slim-bookworm
ARG VERSION=dev
LABEL org.opencontainers.image.title="CloudDeck" \
      org.opencontainers.image.description="Open-source web console for AWS-compatible emulators. Not affiliated with or endorsed by Amazon Web Services." \
      org.opencontainers.image.licenses="Apache-2.0" \
      org.opencontainers.image.version="$VERSION"

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    CLOUDDECK_CONFIG=/etc/clouddeck/config.toml \
    CLOUDDECK_STATE_DIR=/var/lib/clouddeck \
    # Inside a container the app must bind all interfaces to be reachable through a
    # published port. Publish it on loopback (-p 127.0.0.1:3000:3000) to stay local-only.
    CLOUDDECK_HOST=0.0.0.0 \
    CLOUDDECK_PORT=3000

COPY --from=wheel /wheels/*.whl /tmp/
RUN pip install --no-cache-dir /tmp/clouddeck_console-*.whl && rm /tmp/*.whl \
 && groupadd --system --gid 10001 clouddeck \
 && useradd --system --uid 10001 --gid clouddeck --home-dir /var/lib/clouddeck --shell /usr/sbin/nologin clouddeck \
 && install -d -o clouddeck -g clouddeck -m 0750 /var/lib/clouddeck \
 && install -d -m 0755 /etc/clouddeck
COPY --chmod=0644 packaging/config.toml /etc/clouddeck/config.toml
COPY --chmod=0644 LICENSE THIRD_PARTY_NOTICES.md /usr/share/doc/clouddeck/

USER clouddeck
VOLUME ["/var/lib/clouddeck"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["python", "-c", "import os,urllib.request; urllib.request.urlopen(f'http://127.0.0.1:{os.environ.get(\"CLOUDDECK_PORT\",\"3000\")}/', timeout=4)"]
ENTRYPOINT ["clouddeck"]
CMD ["serve"]

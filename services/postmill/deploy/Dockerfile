# SmartVideo shared Postmill image (ONE deployment serves smartvid.app and go.smartvid.app).
#
# Build context MUST be the repository root (it needs vendor/postmill and services/postmill):
#   docker build -f services/postmill/deploy/Dockerfile -t smartvideo-postmill \
#     --build-arg SMARTVIDEO_API_HOST=api.social.smartvid.app \
#     --build-arg SMARTVIDEO_FRAME_ANCESTORS=https://smartvid.app,https://go.smartvid.app \
#     --build-arg NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS=https://smartvid.app=smartvid,https://go.smartvid.app=go .
#
# What differs from upstream's own Dockerfile (vendor/postmill/Dockerfile, which this follows stage for stage):
#   * the eight carried patch files (0001 to 0007) and then the SmartSocial brand layer (services/postmill/brand: icons, page titles,
#     interface strings) are applied to a COPY of the verbatim snapshot (vendor/postmill is never edited);
#   * nginx gets two additions (see render-nginx.mjs): /sso/ -> broker, and the backend's own API host;
#   * the identity broker (services/postmill/broker, zero dependencies) runs next to upstream's three processes;
#   * NO migration step: upstream's entrypoint does not migrate either, and the schema is applied once, separately.
# Build-time values (frame ancestors, bridge hosts) are baked into the Next.js build: one image per environment.
# NEXT_PUBLIC_BACKEND_URL is NOT a build arg: upstream's entrypoint rewrites its placeholder from the runtime value.
#
# NOT BUILT in the session that wrote this file (no container daemon was available); see docs/postmill/DEPLOYMENT_RUNBOOK.md.

# ---------- patched source ----------
FROM node:24.19.0-bookworm-slim AS patched
RUN apt-get update && apt-get install -y --no-install-recommends patch git ca-certificates && rm -rf /var/lib/apt/lists/*
COPY vendor/postmill /src
COPY services/postmill/patches /smartvideo/patches
COPY services/postmill/brand /smartvideo/brand
COPY services/postmill/apply-patches.sh /smartvideo/apply-patches.sh
# apply-patches.sh resolves patches and the brand layer relative to its own directory ($here/patches, $here/brand).
RUN bash /smartvideo/apply-patches.sh /src

# ---------- builder ----------
FROM node:24.19.0-bookworm-slim AS builder
RUN apt-get update && apt-get install -y --no-install-recommends g++ make python3-pip bash ca-certificates \
 && rm -rf /var/lib/apt/lists/*
ENV PUPPETEER_SKIP_DOWNLOAD=1
RUN npm --no-update-notifier --no-fund --global install pnpm@10.34.4
WORKDIR /app
COPY --from=patched /src /app
RUN pnpm install --frozen-lockfile

ARG SMARTVIDEO_FRAME_ANCESTORS=""
ARG NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS=""
ENV SMARTVIDEO_FRAME_ANCESTORS=$SMARTVIDEO_FRAME_ANCESTORS
ENV NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS=$NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS
ENV NEXT_PUBLIC_BACKEND_URL=https://backend-url-not-set.postmill.invalid/api
# Next.js 16.4.2 may stop a build once with a security-advisory message after a successful compile; the identical retry passes
# (observed three times locally). Retry once, never upgrade silently.
RUN NODE_OPTIONS="--max-old-space-size=4096" pnpm run build || NODE_OPTIONS="--max-old-space-size=4096" pnpm run build
RUN rm -rf apps/frontend/.next/cache
RUN CI=true pnpm prune --prod

# SmartVideo nginx config derived from upstream's, with the build failing if upstream's anchors changed.
ARG SMARTVIDEO_API_HOST
COPY services/postmill/deploy/render-nginx.mjs /smartvideo/render-nginx.mjs
RUN test -n "$SMARTVIDEO_API_HOST" \
 && node /smartvideo/render-nginx.mjs /app/docker/nginx.prod.conf /app/docker/nginx.smartvideo.conf --api-host "$SMARTVIDEO_API_HOST"

# ---------- runtime ----------
FROM node:24.19.0-bookworm-slim AS runtime
ARG NEXT_PUBLIC_VERSION
ENV NEXT_PUBLIC_VERSION=$NEXT_PUBLIC_VERSION
RUN apt-get update && apt-get install -y --no-install-recommends \
    nginx chromium ffmpeg fonts-liberation fonts-dejavu-core libcairo2 libpango-1.0-0 libpangocairo-1.0-0 \
    libjpeg62-turbo libgif7 librsvg2-2 ca-certificates curl redis-server \
 && rm -rf /var/lib/apt/lists/*
ENV PUPPETEER_SKIP_DOWNLOAD=1
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium
ENV NODE_ENV=production
ENV TZ=UTC
ENV PORT=3000
ENV SSO_PORT=5100
RUN addgroup --system app && adduser --system --ingroup app --home /app --shell /usr/sbin/nologin app
WORKDIR /app
COPY --from=builder --chown=app:app /app /app
COPY --chown=app:app services/postmill/broker /app/smartvideo/broker
COPY --chown=app:app services/postmill/deploy/entrypoint.sh /app/smartvideo/entrypoint.sh
# Upstream's entrypoint reads /app/docker/nginx.prod.conf; point it at the SmartVideo-derived file instead.
RUN cp /app/docker/nginx.smartvideo.conf /app/docker/nginx.prod.conf
# A named volume mounted at /uploads starts out owned by whatever the image has there; make that the app user.
RUN mkdir -p /uploads && chown app:app /uploads
USER app
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD curl -fsS http://127.0.0.1:5000/api/health/live || exit 1
ENTRYPOINT ["bash", "/app/smartvideo/entrypoint.sh"]

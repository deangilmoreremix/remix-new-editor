# SmartReports service: the vendored upstream app behind the single-sign-on gateway. The build context is the apps/ folder:
#   docker build -f apps/smartreports-brand/Dockerfile -t smartreports apps
# Run it: mount a volume at /data (the SQLite databases and the key live there; /app/service/data is a link to it) and set SMARTREPORTS_SSO_SECRET and HOST_ORIGINS
# (see README.md). On Beam it is deployed with beam/app.py.
#
# The vendored upstream dashboard (apps/smartreports) is RETIRED and not built by default. WITH_UPSTREAM=0 (default) skips copying, patching and building it, so the
# image is smaller and builds faster; the gateway then never starts or proxies it (SMARTREPORTS_UPSTREAM=0). Rollback: build with --build-arg WITH_UPSTREAM=1 and run
# with SMARTREPORTS_UPSTREAM=1. BuildKit (the default builder) leaves the unused upstream-N stage out entirely.
ARG WITH_UPSTREAM=0

FROM node:22-bookworm-slim AS upstream-1
WORKDIR /app/smartreports
COPY smartreports/package.json smartreports/package-lock.json ./
RUN npm ci --no-audit --no-fund
# React 19 for node_modules: upstream pins 18, but Next's app router runs its own React 19 and the PDF renderer (loaded from node_modules)
# must use the same major, or every PDF export fails with "Minified React error #31". The guard fails the build if it did not take.
ENV PR_REACT=19.3.1
RUN npm install --no-save --no-audit --no-fund react@$PR_REACT react-dom@$PR_REACT
COPY smartreports/ ./
# Build-time patches (per-person AI key; public-only fetch; zero-value Web Vitals): patch this COPY of upstream (apps/smartreports stays byte-identical to it) so its AI writing uses the signed-in person's own
# OpenAI key and never one of the pod's, and so its fetches refuse private addresses. Fails the build if upstream has changed enough that the patch no longer fits.
# The branding patch shows the SmartReports name wherever the app shows its own (sidebar, titles, share image, exports, the name the AI writes as).
COPY smartreports-brand/patches/per-person-openai.mjs smartreports-brand/patches/smartreports-branding.mjs /tmp/patches/
COPY smartreports-brand/patches/files/ /tmp/patches/files/
RUN node /tmp/patches/per-person-openai.mjs /app/smartreports && node /tmp/patches/smartreports-branding.mjs /app/smartreports && rm -rf /tmp/patches
# Our next.config.js wraps upstream's (serves the PDF renderer as an external package); upstream's own file is kept alongside.
RUN mv next.config.js next.config.upstream.js
COPY smartreports-brand/next.config.js ./next.config.js
RUN npm run build && npm prune --omit=dev && npm install --no-save --omit=dev --no-audit --no-fund react@$PR_REACT react-dom@$PR_REACT \
 && node -e "const v=require('react/package.json').version; if(!v.startsWith('19.')){console.error('react is '+v);process.exit(1)}"

# The video report maker's browser bundle (React, Remotion and its web renderer in one file), built with esbuild from free-audit/video. Only the finished
# file is copied into the final image, so none of these build tools or their dependencies ship.
# Stand-in for the upstream build when WITH_UPSTREAM=0: just an empty folder where it would have been.
FROM node:22-bookworm-slim AS upstream-0
RUN mkdir -p /app/smartreports
FROM upstream-${WITH_UPSTREAM} AS upstream

FROM node:22-bookworm-slim AS video
WORKDIR /app/free-audit
COPY smartreports-brand/free-audit/package.json smartreports-brand/free-audit/package-lock.json ./
RUN npm ci --no-audit --no-fund
# The studio modules (one source for the pod's own pages and for the two host apps) sit beside free-audit: the build scripts and the pod's server code reach them as ../studio.
COPY smartreports-brand/studio/ /app/studio/
COPY smartreports-brand/free-audit/video/ ./video/
# The Browser AI page's folder is copied before either build: both builds use its studio-plugin.mjs.
COPY smartreports-brand/free-audit/browser-ai/ ./browser-ai/
COPY smartreports-brand/free-audit/src/ai-models.mjs smartreports-brand/free-audit/src/ai-check.mjs ./src/
RUN node video/build-video.mjs && test -s src/ui/video/video.js
# The optional Browser AI page (its script, the two model libraries as separate lazy files, and the WebAssembly runtime), built the same way. Not used unless the operator names a model host.
RUN node browser-ai/build-ai.mjs && test -s src/ui/ai.js && test -s src/ui/ai/engine-transformers.js && test -s src/ui/ai/engine-webllm.js && test -s src/ui/ai/ort/ort-wasm-simd-threaded.wasm

FROM node:22-bookworm-slim
# tini reaps child processes and passes signals on; setpriv (util-linux) lets start.sh drop root after it has fixed the /data disk's owner.
# chromium and fonts are for the browser worker (screenshots, Lighthouse, colour contrast), which runs as its own "browser" user (see start.sh).
RUN apt-get update && apt-get install -y --no-install-recommends tini chromium fonts-liberation fonts-dejavu-core fonts-noto-color-emoji \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --uid 10001 --no-create-home --shell /usr/sbin/nologin browser
ENV LLM_PROVIDER=openai NODE_ENV=production PHANTOM_REACH_HOME=/data UPSTREAM_URL=http://127.0.0.1:3001 SMARTREPORTS_UPSTREAM=0 PORT=3000 FREE_AUDIT_DIR=/data/free-audits CHROMIUM_PATH=/usr/bin/chromium
WORKDIR /app
COPY --from=upstream /app/smartreports /app/service
COPY smartreports-brand/gateway/gateway.mjs smartreports-brand/gateway/auditInput.mjs smartreports-brand/gateway/ssoToken.mjs smartreports-brand/gateway/serverAuth.mjs smartreports-brand/gateway/package.json /app/gateway/
# The free site audit (no API keys): its dependencies first, so editing its code does not reinstall them. The gateway loads it from ../free-audit.
COPY smartreports-brand/free-audit/package.json smartreports-brand/free-audit/package-lock.json /app/free-audit/
RUN cd /app/free-audit && npm ci --omit=dev --no-audit --no-fund
COPY smartreports-brand/free-audit/src/ /app/free-audit/src/
COPY smartreports-brand/studio/ /app/studio/
COPY --from=video /app/free-audit/src/ui/video/video.js /app/free-audit/src/ui/video/video.js
COPY --from=video /app/free-audit/src/ui/ai.js /app/free-audit/src/ui/ai.js
COPY --from=video /app/free-audit/src/ui/ai/ /app/free-audit/src/ui/ai/
# The SmartVideo look for the vendored UI, injected into every page by the gateway (built by theme/build-theme.mjs).
COPY smartreports-brand/theme/theme.css /app/gateway/theme.css
COPY smartreports-brand/start.sh /app/start.sh
# Upstream keeps its SQLite files (audits, saved keys) in <working directory>/data, and only the encryption key under PHANTOM_REACH_HOME.
# Point that folder at the mounted disk, or every restart would lose the audits and the saved keys.
RUN rm -rf /app/service/data && mkdir -p /data && ln -s /data /app/service/data && chown -R node:node /data /app && chown -h node:node /app/service/data && chmod +x /app/start.sh
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:3000/_gate/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
ENTRYPOINT ["tini", "--"]
CMD ["/app/start.sh"]

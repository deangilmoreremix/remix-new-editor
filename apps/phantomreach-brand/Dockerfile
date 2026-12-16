# Phantom Reach service: the vendored upstream app behind the single-sign-on gateway. The build context is the apps/ folder:
#   docker build -f apps/phantomreach-brand/Dockerfile -t phantomreach apps
# Run it: mount a volume at /data (the SQLite database and saved settings live there) and set PHANTOMREACH_SSO_SECRET and HOST_ORIGINS
# (see README.md). On Beam it is deployed with beam/app.py.
FROM node:22-bookworm-slim AS build
WORKDIR /app/phantomreach
COPY phantomreach/package.json phantomreach/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY phantomreach/ ./
RUN npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim
# tini reaps child processes and passes signals on; setpriv (util-linux) lets start.sh drop root after it has fixed the /data disk's owner.
RUN apt-get update && apt-get install -y --no-install-recommends tini && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production PHANTOM_REACH_HOME=/data UPSTREAM_URL=http://127.0.0.1:3001 PORT=3000
WORKDIR /app
COPY --from=build /app/phantomreach /app/service
COPY phantomreach-brand/gateway/gateway.mjs phantomreach-brand/gateway/ssoToken.mjs phantomreach-brand/gateway/package.json /app/gateway/
COPY phantomreach-brand/start.sh /app/start.sh
RUN mkdir -p /data && chown -R node:node /data /app && chmod +x /app/start.sh
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:3000/_gate/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
ENTRYPOINT ["tini", "--"]
CMD ["/app/start.sh"]

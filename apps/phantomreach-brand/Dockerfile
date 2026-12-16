# Phantom Reach service: the vendored upstream app behind the access gateway.
# Build from the repository root:  docker build -f apps/phantomreach-brand/Dockerfile -t phantomreach .
# Run: mount a volume at /data (the SQLite database and saved settings live there) and set the variables in README.md.
FROM node:22-bookworm-slim AS build
WORKDIR /app/apps/phantomreach
COPY apps/phantomreach/package.json apps/phantomreach/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY apps/phantomreach/ ./
RUN npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim
ENV NODE_ENV=production PHANTOM_REACH_HOME=/data UPSTREAM_URL=http://127.0.0.1:3001 PORT=3000
WORKDIR /app
COPY --from=build /app/apps/phantomreach /app/service
COPY apps/phantomreach-brand/gateway/package.json apps/phantomreach-brand/gateway/package-lock.json /app/gateway/
RUN cd /app/gateway && npm ci --omit=dev --no-audit --no-fund
COPY apps/phantomreach-brand/gateway/gateway.mjs /app/gateway/
COPY apps/phantomreach-brand/start.sh /app/start.sh
RUN mkdir -p /data && chown -R node:node /data /app && chmod +x /app/start.sh
USER node
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:3000/_gate/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["/app/start.sh"]

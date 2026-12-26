# ─── Build Stage ──────────────────────────────────────────────────────────
FROM node:22-slim AS builder
WORKDIR /app

# build tools for native modules (better-sqlite3)
RUN apt-get update && apt-get install -y python3 make g++ && rm -rf /var/lib/apt/lists/*

COPY package*.json ./
RUN npm install

COPY . .

# NEXT_PUBLIC_* vars are inlined at build time, so GA4 needs to be a build arg
ARG NEXT_PUBLIC_GA_MEASUREMENT_ID
ENV NEXT_PUBLIC_GA_MEASUREMENT_ID=$NEXT_PUBLIC_GA_MEASUREMENT_ID

# Which application to build: "app", or "admin" for the manager's one
ARG SITE=app
ENV SITE=$SITE
RUN npm run build \
 && DIST=$([ "$SITE" = admin ] && echo .next-admin || echo .next) \
 && mkdir -p /out && cp -r $DIST/standalone/. /out/ \
 && cp -r $DIST/static /out/$DIST/static && cp -r public /out/public

# ─── Runtime Stage ────────────────────────────────────────────────────────
FROM node:22-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV DATA_DIR=/app/data

RUN mkdir -p /app/data/uploads

# Next.js standalone output bundles only what's needed to run
COPY --from=builder /out ./

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD node -e "require('http').get('http://localhost:' + process.env.PORT + '/api/auth/me', r => r.statusCode === 200 ? process.exit(0) : process.exit(1)).on('error', () => process.exit(1))"

CMD ["node", "server.js"]

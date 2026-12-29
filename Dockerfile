# Stage 1: Build TypeScript
FROM node:24-slim AS builder
WORKDIR /app

COPY package.json package-lock.json tsconfig.json ./
RUN npm ci

COPY src ./src
RUN npm run build

# Stage 2: Production runtime (Node 24 + Python edge-tts)
FROM node:24-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3456

RUN apt-get update && \
    apt-get install -y --no-install-recommends python3 python3-pip ca-certificates wget && \
    pip3 install --no-cache-dir --break-system-packages edge-tts && \
    rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=builder /app/dist ./dist
COPY public ./public
COPY .env.example ./.env.example

RUN mkdir -p /app/data/tts_cache /app/rules_plain

EXPOSE 3456

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3456/api/status >/dev/null 2>&1 || exit 1

CMD ["node", "dist/server.js"]

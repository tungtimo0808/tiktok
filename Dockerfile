# Stage 1: Build TypeScript
FROM node:24-slim AS builder
WORKDIR /app

COPY package.json package-lock.json tsconfig.json ./
RUN npm ci

COPY src ./src
RUN npm run build

# Stage 2: Production runtime (Node 24 + Python edge-tts + VieNeu-TTS v3turbo ONNX)
FROM node:24-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3456
ENV HF_HOME=/app/data/hf_cache
ENV VIENEU_TTS_URL=http://127.0.0.1:8765
ENV ENABLE_VIENEU_LOCAL=true

RUN apt-get update && \
    apt-get install -y --no-install-recommends python3 python3-pip libsndfile1 ca-certificates wget && \
    pip3 install --no-cache-dir --break-system-packages edge-tts vieneu && \
    rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=builder /app/dist ./dist
COPY public ./public
COPY scripts/vieneu_server.py ./scripts/vieneu_server.py
COPY scripts/docker-entrypoint.sh ./scripts/docker-entrypoint.sh
COPY .env.example ./.env.example

RUN chmod +x /app/scripts/docker-entrypoint.sh && \
    mkdir -p /app/data/tts_cache /app/data/hf_cache /app/rules_plain

EXPOSE 3456

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3456/api/status >/dev/null 2>&1 || exit 1

CMD ["/app/scripts/docker-entrypoint.sh"]

# Build from the repository root with: docker build -f backend/Dockerfile .
FROM node:22-bookworm-slim AS node-deps
WORKDIR /app/backend
COPY backend/package.json ./
RUN npm install

FROM node-deps AS node-builder
COPY backend/ ./
RUN npm run build

FROM node:22-bookworm-slim AS node-production-deps
WORKDIR /app/backend
COPY backend/package.json ./
RUN npm install --omit=dev

FROM node:22-bookworm-slim AS runner
ENV NODE_ENV=production \
    PORT=4000 \
    HACKEVAL_ATS_URL=http://127.0.0.1:8001 \
    DATA_DIR=/home/data/hackeval \
    PYTHONPATH=/app/Hackathon-ATS

RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 python3-venv passwd \
  && rm -rf /var/lib/apt/lists/* \
  && python3 -m venv /opt/hackeval-venv
ENV PATH="/opt/hackeval-venv/bin:${PATH}"

WORKDIR /app
COPY Hackathon-ATS/requirements.txt /tmp/hackeval-requirements.txt
RUN pip install --no-cache-dir -r /tmp/hackeval-requirements.txt

COPY --from=node-production-deps /app/backend/node_modules ./backend/node_modules
COPY --from=node-builder /app/backend/dist ./backend/dist
COPY backend/package.json ./backend/package.json
COPY Hackathon-ATS/hackeval ./Hackathon-ATS/hackeval
COPY backend/entrypoint.sh /entrypoint.sh

RUN mkdir -p /home/data/hackeval \
  && groupadd --system --gid 1001 app \
  && useradd --system --uid 1001 --gid app --home-dir /home/data app \
  && chown -R app:app /home/data \
  && chmod +x /entrypoint.sh

USER app
EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD node -e "const p=process.env.PORT||4000; fetch('http://127.0.0.1:'+p+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["/entrypoint.sh"]

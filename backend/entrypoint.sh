#!/bin/sh
set -eu

mkdir -p "${DATA_DIR:-/home/data/hackeval}"
python -m uvicorn hackeval.api:app --host 127.0.0.1 --port 8001 &
ATS_PID=$!
NODE_PID=

cleanup() {
  if [ -n "${NODE_PID:-}" ]; then
    kill -TERM "$NODE_PID" 2>/dev/null || true
  fi
  kill -TERM "$ATS_PID" 2>/dev/null || true
  wait "$ATS_PID" 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 143' TERM INT

ready=false
for attempt in $(seq 1 60); do
  if ! kill -0 "$ATS_PID" 2>/dev/null; then
    echo "HackEval service exited before becoming ready." >&2
    wait "$ATS_PID" || true
    exit 1
  fi
  if python -c 'from urllib.request import urlopen; urlopen("http://127.0.0.1:8001/health", timeout=1)' >/dev/null 2>&1; then
    ready=true
    break
  fi
  sleep 1
done

if [ "$ready" != true ]; then
  echo "HackEval service did not become ready within 60 seconds." >&2
  exit 1
fi

node /app/backend/dist/server.js &
NODE_PID=$!
wait "$NODE_PID"

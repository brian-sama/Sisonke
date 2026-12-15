#!/usr/bin/env bash
# Serevo VPS deployment & Ollama model update script.
#
# Safely backs up PostgreSQL and voice uploads, ensures CHAT_ENCRYPTION_KEY is set,
# installs/selects the requested Ollama model tier, runs migrations through 0015,
# optionally syncs BGE-M3 hybrid RAG embeddings, rebuilds backend + admin, and verifies health.
#
# Usage (from the Serevo repo root on your Linux VPS):
#   bash scripts/deploy-vps.sh                         # Default: serevo:4b-chat-v3 (12 GB VPS)
#   bash scripts/deploy-vps.sh --model gemma4-e4b      # 12-16 GB RAM VPS
#   bash scripts/deploy-vps.sh --model qwen3.5-9b --multilingual --hybrid-rag
#   bash scripts/deploy-vps.sh --model gemma4-12b --multilingual --hybrid-rag
#   bash scripts/deploy-vps.sh --host-ollama           # Use Ollama running directly on VPS host instead of Docker

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SEREVO_DIR="$ROOT_DIR/serevo"
ENV_FILE="$SEREVO_DIR/.env"
BACKUP_DIR="${BACKUP_DIR:-$HOME/serevo-backups}"

MODEL_PRESET="serevo-v3"
HOST_OLLAMA="false"
HYBRID_RAG="false"
MULTILINGUAL="false"
SKIP_GIT_PULL="false"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --model)
      MODEL_PRESET="${2:-}"
      shift 2
      ;;
    --host-ollama)
      HOST_OLLAMA="true"
      shift
      ;;
    --hybrid-rag)
      HYBRID_RAG="true"
      shift
      ;;
    --multilingual)
      MULTILINGUAL="true"
      shift
      ;;
    --skip-git-pull)
      SKIP_GIT_PULL="true"
      shift
      ;;
    -h|--help)
      sed -n '2,15p' "$0"
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

case "$MODEL_PRESET" in
  serevo-v3)
    OLLAMA_TAG="serevo:4b-chat-v3"
    COMPOSE_OVERLAY="$ROOT_DIR/qwen4b/compose.v3.yml"
    ;;
  gemma4-e4b)
    OLLAMA_TAG="serevo-gemma4-e4b"
    BASE_PULL="gemma4:e4b"
    MODELFILE="$ROOT_DIR/ai-training/models/Modelfile.gemma4-e4b"
    COMPOSE_OVERLAY="$ROOT_DIR/ai-training/models/compose.gemma4-e4b.yml"
    ;;
  qwen3.5-9b)
    OLLAMA_TAG="serevo-qwen35-9b"
    BASE_PULL="qwen3.5:9b"
    MODELFILE="$ROOT_DIR/ai-training/models/Modelfile.qwen3.5-9b"
    COMPOSE_OVERLAY="$ROOT_DIR/ai-training/models/compose.qwen3.5-9b.yml"
    ;;
  gemma4-12b)
    OLLAMA_TAG="serevo-gemma4-12b"
    BASE_PULL="gemma4:12b"
    MODELFILE="$ROOT_DIR/ai-training/models/Modelfile.gemma4-12b"
    COMPOSE_OVERLAY="$ROOT_DIR/ai-training/models/compose.gemma4-12b.yml"
    ;;
  *)
    echo "Unsupported --model '$MODEL_PRESET'. Use: serevo-v3 | gemma4-e4b | qwen3.5-9b | gemma4-12b" >&2
    exit 1
    ;;
esac

dc() {
  docker compose --env-file "$ENV_FILE" -f "$SEREVO_DIR/docker-compose.prod.yml" -f "$COMPOSE_OVERLAY" "$@"
}

upsert_env() {
  local key="$1"
  local value="$2"
  touch "$ENV_FILE"
  if grep -q "^${key}=" "$ENV_FILE"; then
    sed -i.bak "s|^${key}=.*|${key}=${value}|" "$ENV_FILE" && rm -f "${ENV_FILE}.bak"
  else
    printf '%s=%s\n' "$key" "$value" >> "$ENV_FILE"
  fi
}

echo "==> [1/6] Checking environment file ($ENV_FILE)"
if [[ ! -f "$ENV_FILE" ]]; then
  echo "ERROR: $ENV_FILE not found. Create it with POSTGRES_PASSWORD and JWT_SECRET first." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

if [[ -z "${POSTGRES_PASSWORD:-}" || -z "${JWT_SECRET:-}" ]]; then
  echo "ERROR: POSTGRES_PASSWORD and JWT_SECRET must be set in $ENV_FILE." >&2
  exit 1
fi

if [[ -z "${CHAT_ENCRYPTION_KEY:-}" ]]; then
  NEW_KEY="$(openssl rand -hex 32 2>/dev/null || python3 -c 'import secrets; print(secrets.token_hex(32))')"
  upsert_env "CHAT_ENCRYPTION_KEY" "$NEW_KEY"
  export CHAT_ENCRYPTION_KEY="$NEW_KEY"
  echo "Generated new CHAT_ENCRYPTION_KEY in $ENV_FILE — BACK THIS KEY UP SECURELY!"
fi

echo "==> [2/6] Backing up PostgreSQL and existing voice uploads to $BACKUP_DIR"
STAMP="$(date +%F_%H%M%S)"
mkdir -p "$BACKUP_DIR/voice_$STAMP"
if dc ps --status running --services 2>/dev/null | grep -q '^db$'; then
  dc exec -T db pg_dump -U "${POSTGRES_USER:-serevo}" "${POSTGRES_DB:-serevo}" \
    > "$BACKUP_DIR/serevo_db_${STAMP}.sql"
  echo "Saved DB backup: $BACKUP_DIR/serevo_db_${STAMP}.sql"
else
  echo "DB container not currently running; skipping pre-upgrade pg_dump."
fi
if dc ps --status running --services 2>/dev/null | grep -q '^backend$'; then
  dc cp backend:/app/uploads/. "$BACKUP_DIR/voice_$STAMP/" 2>/dev/null || true
fi

if [[ "$SKIP_GIT_PULL" != "true" ]]; then
  echo "==> [3/6] Pulling latest code"
  git -C "$ROOT_DIR" pull --ff-only
else
  echo "==> [3/6] Skipping git pull (--skip-git-pull)"
fi

echo "==> [4/6] Preparing Ollama model: $OLLAMA_TAG"
if [[ "$HOST_OLLAMA" != "true" ]]; then
  dc up -d ollama
fi

if [[ "$MODEL_PRESET" == "serevo-v3" ]]; then
  if [[ ! -f "$ROOT_DIR/qwen4b/result/trained-block.bin" ]]; then
    echo "ERROR: $ROOT_DIR/qwen4b/result/trained-block.bin is missing (git ignores *.bin)." >&2
    echo "Copy it from your workstation first, e.g.:" >&2
    echo "  scp -r qwen4b/result qwen4b/reference user@your-vps:$ROOT_DIR/qwen4b/" >&2
    exit 1
  fi
  if [[ "$HOST_OLLAMA" == "true" ]]; then
    (cd "$ROOT_DIR/qwen4b" && bash install.sh)
  else
    (cd "$ROOT_DIR/qwen4b" && sha256sum -c SHA256SUMS && python3 assemble.py)
    dc cp "$ROOT_DIR/qwen4b/Modelfile" ollama:/tmp/Modelfile
    dc cp "$ROOT_DIR/qwen4b/serevo-4b-Q4_K_M.gguf" ollama:/tmp/serevo-4b-Q4_K_M.gguf
    dc exec -T ollama ollama create "$OLLAMA_TAG" -f /tmp/Modelfile
    dc exec -T ollama rm -f /tmp/Modelfile /tmp/serevo-4b-Q4_K_M.gguf
  fi
else
  if [[ "$HOST_OLLAMA" == "true" ]]; then
    ollama pull "$BASE_PULL"
    ollama create "$OLLAMA_TAG" -f "$MODELFILE"
  else
    dc exec -T ollama ollama pull "$BASE_PULL"
    dc cp "$MODELFILE" "ollama:/tmp/Modelfile.${MODEL_PRESET}"
    dc exec -T ollama ollama create "$OLLAMA_TAG" -f "/tmp/Modelfile.${MODEL_PRESET}"
    dc exec -T ollama rm -f "/tmp/Modelfile.${MODEL_PRESET}"
  fi
fi

if [[ "$HYBRID_RAG" == "true" ]]; then
  echo "Pulling BGE-M3 embedding model for hybrid pgvector RAG..."
  if [[ "$HOST_OLLAMA" == "true" ]]; then
    ollama pull "${OLLAMA_EMBED_MODEL:-bge-m3}"
  else
    dc exec -T ollama ollama pull "${OLLAMA_EMBED_MODEL:-bge-m3}"
  fi
fi

echo "==> [5/6] Updating .env runtime settings & rebuilding stack"
upsert_env "LOCAL_AI_ENABLED" "true"
upsert_env "EXTERNAL_AI_FALLBACK_ENABLED" "false"
upsert_env "OLLAMA_CHAT_MODEL" "$OLLAMA_TAG"
if [[ "$HOST_OLLAMA" == "true" ]]; then
  upsert_env "OLLAMA_BASE_URL" "http://127.0.0.1:11434"
fi
if [[ "$HYBRID_RAG" == "true" ]]; then
  upsert_env "RAG_VECTOR_ENABLED" "true"
fi
if [[ "$MULTILINGUAL" == "true" ]]; then
  upsert_env "MULTILINGUAL_CHAT_ENABLED" "true"
fi

dc up -d --build db migrate backend admin

if [[ -n "$(ls -A "$BACKUP_DIR/voice_$STAMP" 2>/dev/null)" ]]; then
  echo "Restoring backed-up voice uploads into voice_uploads volume..."
  dc cp "$BACKUP_DIR/voice_$STAMP/." backend:/app/uploads/ || true
fi

if [[ "$HYBRID_RAG" == "true" ]]; then
  echo "Syncing RAG BGE-M3 embeddings into PostgreSQL..."
  dc exec -T backend npm run rag:index
fi

echo "==> [6/6] Verifying health and active model config"
PORT="${BACKEND_HOST_PORT:-3017}"
for i in $(seq 1 15); do
  if curl -fsS "http://127.0.0.1:${PORT}/api/health" >/dev/null 2>&1; then
    break
  fi
  sleep 2
done

echo "--- /api/health ---"
curl -fsS "http://127.0.0.1:${PORT}/api/health"
echo ""
echo "--- /api/chatbot/models ---"
curl -fsS "http://127.0.0.1:${PORT}/api/chatbot/models"
echo ""
echo "Deployment complete!"

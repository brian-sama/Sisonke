#!/usr/bin/env bash
# ==============================================================================
# Serevo v4 — All-in-One VPS Deployment, Model Update & Verification Script
# ==============================================================================
# What this script does on your Linux VPS (idempotent & rollback-safe):
#   1. Checks prerequisites (Docker, Compose, Python 3, curl, sha256sum, disk)
#   2. Saves rollback info + backs up PostgreSQL, voice uploads, and .env
#   3. Pulls latest code from git (unless --skip-git-pull)
#   4. Ensures CHAT_ENCRYPTION_KEY & safe v4 runtime defaults exist in serevo/.env
#   5. Installs/updates the selected Ollama model (Docker Ollama or --host-ollama)
#   6. Starts PostgreSQL, runs migrations through 0017 BEFORE starting new backend,
#      and verifies every schema column with schema-check.cjs
#   7. Rebuilds & restarts backend + admin, restores voice uploads, and optionally
#      syncs BGE-M3 hybrid RAG embeddings (--hybrid-rag)
#   8. Optionally updates & reloads host Caddy (/etc/caddy/Caddyfile) with
#      X-Serevo-Guest + Authorization log redaction (--update-caddy)
#   9. Verifies /api/health, /api/chatbot/models, admin HTTP 200, and live model
#      generation (plus optional --run-benchmarks)
#
# Usage (from your Serevo repo root on the VPS):
#   bash scripts/deploy-vps.sh
#   bash scripts/deploy-vps.sh --model serevo-v3 --update-caddy
#   bash scripts/deploy-vps.sh --model gemma4-e4b --multilingual --hybrid-rag
#   bash scripts/deploy-vps.sh --model gemma4-12b --multilingual --hybrid-rag
#   bash scripts/deploy-vps.sh --model qwen3.5-9b --multilingual --hybrid-rag
#
# Flags:
#   --model <preset>    serevo-v3 (default, 12 GB VPS) | gemma4-e4b | qwen3.5-9b | gemma4-12b
#   --host-ollama       Use Ollama running directly on the VPS host (127.0.0.1:11434)
#   --force-model       Rebuild/recreate the Ollama model tag even if already present
#   --hybrid-rag        Pull bge-m3, set RAG_VECTOR_ENABLED=true, and run npm run rag:index
#   --multilingual      Set MULTILINGUAL_CHAT_ENABLED=true (default: false)
#   --update-caddy      Back up /etc/caddy/Caddyfile, install serevo/Caddyfile, and reload Caddy
#   --run-benchmarks    Run post-deploy Ollama latency/memory benchmark (off-peak recommended)
#   --skip-git-pull     Skip git pull (useful if you copied files manually via scp/rsync)
#   --base <path>       Pass an offline base GGUF path to qwen4b/assemble.py
# ==============================================================================

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SEREVO_DIR="$ROOT_DIR/serevo"
ENV_FILE=""
COMPOSE_PROJECT="${COMPOSE_PROJECT_NAME:-serevo}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/serevo-backups}"

MODEL_PRESET="serevo-v3"
HOST_OLLAMA="false"
FORCE_MODEL="false"
HYBRID_RAG="false"
MULTILINGUAL="false"
UPDATE_CADDY="false"
RUN_BENCHMARKS="false"
SKIP_GIT_PULL="false"
OFFLINE_BASE_GGUF=""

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
    --force-model)
      FORCE_MODEL="true"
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
    --update-caddy)
      UPDATE_CADDY="true"
      shift
      ;;
    --run-benchmarks)
      RUN_BENCHMARKS="true"
      shift
      ;;
    --skip-git-pull)
      SKIP_GIT_PULL="true"
      shift
      ;;
    --base)
      OFFLINE_BASE_GGUF="${2:-}"
      shift 2
      ;;
    --env-file)
      ENV_FILE="${2:-}"
      shift 2
      ;;
    -h|--help)
      sed -n '2,35p' "$0"
      exit 0
      ;;
    *)
      echo "ERROR: Unknown option: $1 (run with --help for usage)" >&2
      exit 1
      ;;
  esac
done

case "$MODEL_PRESET" in
  serevo-v3)
    OLLAMA_TAG="serevo:4b-chat-v3"
    COMPOSE_OVERLAY="$SEREVO_DIR/docker-compose.vps-12gb.yml"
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
    echo "ERROR: Unsupported --model '$MODEL_PRESET'. Use: serevo-v3 | gemma4-e4b | qwen3.5-9b | gemma4-12b" >&2
    exit 1
    ;;
esac

dc() {
  docker compose -p "$COMPOSE_PROJECT" --env-file "$ENV_FILE" \
    -f "$SEREVO_DIR/docker-compose.prod.yml" \
    -f "$COMPOSE_OVERLAY" "$@"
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

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || {
    echo "ERROR: Required command '$1' is not installed." >&2
    exit 1
  }
}

# ------------------------------------------------------------------------------
echo "==> [1/9] Preflight checks"
# ------------------------------------------------------------------------------
require_cmd docker
require_cmd curl
require_cmd python3
require_cmd sha256sum
if [[ "$SKIP_GIT_PULL" != "true" ]]; then require_cmd git; fi
if [[ "$HOST_OLLAMA" == "true" ]]; then require_cmd ollama; fi
docker compose version >/dev/null 2>&1 || {
  echo "ERROR: Docker Compose v2 plugin ('docker compose') is required." >&2
  exit 1
}

if [[ -z "$ENV_FILE" ]]; then
  for candidate in "$SEREVO_DIR/.env.production" "$SEREVO_DIR/.env" "$ROOT_DIR/.env.production" "$ROOT_DIR/.env"; do
    if [[ -f "$candidate" ]]; then
      ENV_FILE="$candidate"
      break
    fi
  done
fi

if [[ -z "$ENV_FILE" || ! -f "$ENV_FILE" ]]; then
  echo "ERROR: No .env file found (checked serevo/.env.production, serevo/.env, .env.production, .env)." >&2
  echo "Pass --env-file /path/to/.env or create $SEREVO_DIR/.env.production with POSTGRES_PASSWORD and JWT_SECRET." >&2
  exit 1
fi
echo "    Using env file: $ENV_FILE (Docker Compose project: $COMPOSE_PROJECT)"

set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

if [[ -z "${POSTGRES_PASSWORD:-}" || -z "${JWT_SECRET:-}" ]]; then
  echo "ERROR: POSTGRES_PASSWORD and JWT_SECRET must both be set in $ENV_FILE." >&2
  exit 1
fi

AVAIL_GB="$(df -BG "$ROOT_DIR" | awk 'NR==2 {gsub(/G/,"",$4); print $4}')"
echo "    Disk free on $(df -h "$ROOT_DIR" | awk 'NR==2 {print $6}'): ${AVAIL_GB} GB | Model preset: ${MODEL_PRESET} (${OLLAMA_TAG})"
if [[ "$MODEL_PRESET" == "serevo-v3" && "${AVAIL_GB:-0}" -lt 8 ]]; then
  echo "WARNING: Less than 8 GB free disk. Model assembly needs ~6-10 GB free." >&2
fi

# ------------------------------------------------------------------------------
echo "==> [2/9] Backing up database, voice uploads, .env, and rollback metadata"
# ------------------------------------------------------------------------------
STAMP="$(date +%F_%H%M%S)"
mkdir -p "$BACKUP_DIR/voice_$STAMP"
chmod 700 "$BACKUP_DIR"

PREV_COMMIT="$(git -C "$ROOT_DIR" rev-parse --short HEAD 2>/dev/null || echo 'unknown')"
PREV_MODEL="${OLLAMA_CHAT_MODEL:-unknown}"
cp "$ENV_FILE" "$BACKUP_DIR/env_${STAMP}.bak"
chmod 600 "$BACKUP_DIR/env_${STAMP}.bak"

cat > "$BACKUP_DIR/rollback_${STAMP}.txt" <<EOF
Timestamp: $STAMP
Previous git commit: $PREV_COMMIT
Previous OLLAMA_CHAT_MODEL: $PREV_MODEL
Env backup: $BACKUP_DIR/env_${STAMP}.bak
DB backup: $BACKUP_DIR/serevo_db_${STAMP}.sql.gz
Voice backup: $BACKUP_DIR/voice_${STAMP}/
EOF

if dc ps --status running --services 2>/dev/null | grep -q '^db$'; then
  dc exec -T db pg_dump -U "${POSTGRES_USER:-serevo}" "${POSTGRES_DB:-serevo}" \
    | gzip -c > "$BACKUP_DIR/serevo_db_${STAMP}.sql.gz"
  if [[ ! -s "$BACKUP_DIR/serevo_db_${STAMP}.sql.gz" ]]; then
    echo "ERROR: PostgreSQL backup produced an empty file; aborting." >&2
    exit 1
  fi
  echo "    DB backup saved: $BACKUP_DIR/serevo_db_${STAMP}.sql.gz"
else
  echo "    DB container not currently running; skipping pre-upgrade pg_dump."
fi

if dc ps --status running --services 2>/dev/null | grep -q '^backend$'; then
  dc cp backend:/app/uploads/. "$BACKUP_DIR/voice_$STAMP/" 2>/dev/null || true
  echo "    Voice uploads backed up to: $BACKUP_DIR/voice_$STAMP/"
fi

# ------------------------------------------------------------------------------
echo "==> [3/9] Updating repository source"
# ------------------------------------------------------------------------------
if [[ "$SKIP_GIT_PULL" != "true" ]]; then
  git -C "$ROOT_DIR" pull --ff-only
else
  echo "    Skipped (--skip-git-pull)."
fi

# ------------------------------------------------------------------------------
echo "==> [4/9] Ensuring v4 environment settings & encryption key"
# ------------------------------------------------------------------------------
if [[ -z "${CHAT_ENCRYPTION_KEY:-}" ]]; then
  NEW_KEY="$(openssl rand -hex 32 2>/dev/null || python3 -c 'import secrets; print(secrets.token_hex(32))')"
  upsert_env "CHAT_ENCRYPTION_KEY" "$NEW_KEY"
  export CHAT_ENCRYPTION_KEY="$NEW_KEY"
  echo ""
  echo "    [IMPORTANT] Generated new CHAT_ENCRYPTION_KEY in $ENV_FILE."
  echo "    Save an offline backup of this key in your password manager!"
  echo ""
fi

upsert_env "LOCAL_AI_ENABLED" "true"
upsert_env "EXTERNAL_AI_FALLBACK_ENABLED" "false"
upsert_env "OLLAMA_CHAT_MODEL" "$OLLAMA_TAG"
if [[ "$HOST_OLLAMA" == "true" ]]; then
  upsert_env "OLLAMA_BASE_URL" "http://127.0.0.1:11434"
fi
if [[ "$HYBRID_RAG" == "true" ]]; then
  upsert_env "RAG_VECTOR_ENABLED" "true"
else
  grep -q '^RAG_VECTOR_ENABLED=' "$ENV_FILE" || upsert_env "RAG_VECTOR_ENABLED" "false"
fi
if [[ "$MULTILINGUAL" == "true" ]]; then
  upsert_env "MULTILINGUAL_CHAT_ENABLED" "true"
else
  grep -q '^MULTILINGUAL_CHAT_ENABLED=' "$ENV_FILE" || upsert_env "MULTILINGUAL_CHAT_ENABLED" "false"
fi

# Validate merged compose configuration before touching services
dc config --quiet

# ------------------------------------------------------------------------------
echo "==> [5/9] Installing / verifying Ollama model: $OLLAMA_TAG"
# ------------------------------------------------------------------------------
ollama_has_tag() {
  if [[ "$HOST_OLLAMA" == "true" ]]; then
    ollama list | awk 'NR>1 {print $1}' | grep -Fxq "$1"
  else
    dc exec -T ollama ollama list | awk 'NR>1 {print $1}' | grep -Fxq "$1"
  fi
}

if [[ "$HOST_OLLAMA" != "true" ]]; then
  dc up -d ollama
  echo "    Waiting for Ollama container..."
  for _ in $(seq 1 20); do
    if dc exec -T ollama ollama list >/dev/null 2>&1; then break; fi
    sleep 2
  done
fi

if [[ "$FORCE_MODEL" != "true" ]] && ollama_has_tag "$OLLAMA_TAG"; then
  echo "    Model tag '$OLLAMA_TAG' already installed (use --force-model to rebuild)."
else
  if [[ "$MODEL_PRESET" == "serevo-v3" ]]; then
    if [[ ! -f "$ROOT_DIR/qwen4b/result/trained-block.bin" ]]; then
      echo "ERROR: $ROOT_DIR/qwen4b/result/trained-block.bin is missing (git ignores *.bin)." >&2
      echo "Copy it from your workstation first:" >&2
      echo "  scp -r qwen4b/result qwen4b/reference user@your-vps:$ROOT_DIR/qwen4b/" >&2
      exit 1
    fi
    ASSEMBLE_ARGS=()
    if [[ -n "$OFFLINE_BASE_GGUF" ]]; then
      ASSEMBLE_ARGS=(--base "$OFFLINE_BASE_GGUF")
    fi
    if [[ "$HOST_OLLAMA" == "true" ]]; then
      (cd "$ROOT_DIR/qwen4b" && bash install.sh "${ASSEMBLE_ARGS[@]}")
    else
      (cd "$ROOT_DIR/qwen4b" && sha256sum -c SHA256SUMS && python3 assemble.py "${ASSEMBLE_ARGS[@]}")
      dc cp "$ROOT_DIR/qwen4b/Modelfile" ollama:/tmp/Modelfile
      dc cp "$ROOT_DIR/qwen4b/serevo-4b-Q4_K_M.gguf" ollama:/tmp/serevo-4b-Q4_K_M.gguf
      dc exec -T ollama ollama create "$OLLAMA_TAG" -f /tmp/Modelfile
      dc exec -T ollama rm -f /tmp/Modelfile /tmp/serevo-4b-Q4_K_M.gguf
      rm -f "$ROOT_DIR/qwen4b/serevo-4b-Q4_K_M.gguf"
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
fi

if [[ "$HYBRID_RAG" == "true" ]]; then
  EMBED_MODEL="${OLLAMA_EMBED_MODEL:-bge-m3}"
  echo "    Ensuring embedding model '$EMBED_MODEL' is pulled..."
  if [[ "$HOST_OLLAMA" == "true" ]]; then
    ollama pull "$EMBED_MODEL"
  else
    dc exec -T ollama ollama pull "$EMBED_MODEL"
  fi
fi

# ------------------------------------------------------------------------------
echo "==> [6/9] Starting PostgreSQL & running migrations through 0017 (before backend)"
# ------------------------------------------------------------------------------
dc up -d db
echo "    Waiting for PostgreSQL to become healthy..."
for _ in $(seq 1 30); do
  if dc exec -T db pg_isready -U "${POSTGRES_USER:-serevo}" -d "${POSTGRES_DB:-serevo}" >/dev/null 2>&1; then
    break
  fi
  sleep 2
done

dc build migrate backend admin
dc run --rm migrate
echo "    Verifying all Drizzle schema columns exist in PostgreSQL..."
dc run --rm migrate node schema-check.cjs

# ------------------------------------------------------------------------------
echo "==> [7/9] Starting updated backend + admin & restoring voice uploads"
# ------------------------------------------------------------------------------
if [[ "$HOST_OLLAMA" == "true" ]]; then
  dc up -d --no-deps backend admin
else
  dc up -d backend admin
fi

if [[ -n "$(ls -A "$BACKUP_DIR/voice_$STAMP" 2>/dev/null || true)" ]]; then
  echo "    Restoring backed-up voice uploads into voice_uploads volume..."
  dc cp "$BACKUP_DIR/voice_$STAMP/." backend:/app/uploads/ || true
fi

if [[ "$HYBRID_RAG" == "true" ]]; then
  echo "    Indexing WHO/CBT/Zimbabwe RAG cards with BGE-M3 embeddings..."
  dc exec -T backend npm run rag:index
fi

# ------------------------------------------------------------------------------
echo "==> [8/9] Checking reverse proxy (Caddy X-Serevo-Guest redaction & streaming)"
# ------------------------------------------------------------------------------
if [[ "$UPDATE_CADDY" == "true" ]]; then
  if [[ -f /etc/caddy/Caddyfile ]]; then
    sudo cp /etc/caddy/Caddyfile "$BACKUP_DIR/Caddyfile_${STAMP}.bak"
    sudo cp "$SEREVO_DIR/Caddyfile" /etc/caddy/Caddyfile
    sudo caddy validate --config /etc/caddy/Caddyfile
    sudo systemctl reload caddy
    echo "    Updated /etc/caddy/Caddyfile and reloaded Caddy."
  else
    echo "    NOTE: /etc/caddy/Caddyfile not found. Apply $SEREVO_DIR/Caddyfile to your proxy manually."
  fi
elif [[ -f /etc/caddy/Caddyfile ]] && ! grep -q 'X-Serevo-Guest' /etc/caddy/Caddyfile; then
  echo "    NOTE: Your /etc/caddy/Caddyfile does not yet redact X-Serevo-Guest."
  echo "    Re-run with --update-caddy or copy $SEREVO_DIR/Caddyfile and reload Caddy."
fi

# ------------------------------------------------------------------------------
echo "==> [9/9] Live health, model & smoke verification"
# ------------------------------------------------------------------------------
BACKEND_PORT="${BACKEND_HOST_PORT:-3017}"
ADMIN_PORT="${ADMIN_HOST_PORT:-3016}"

for _ in $(seq 1 20); do
  if curl -fsS "http://127.0.0.1:${BACKEND_PORT}/api/health" >/dev/null 2>&1; then
    break
  fi
  sleep 2
done

echo "--- Backend /api/health ---"
curl -fsS "http://127.0.0.1:${BACKEND_PORT}/api/health"
echo ""

echo "--- Backend /api/chatbot/models ---"
curl -fsS "http://127.0.0.1:${BACKEND_PORT}/api/chatbot/models"
echo ""

echo "--- Admin Dashboard HTTP check ---"
ADMIN_CODE="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${ADMIN_PORT}/")"
echo "Admin dashboard (127.0.0.1:${ADMIN_PORT}): HTTP ${ADMIN_CODE}"
if [[ "$ADMIN_CODE" != "200" ]]; then
  echo "WARNING: Admin dashboard returned HTTP ${ADMIN_CODE}." >&2
fi

echo "--- Warm-loading & testing Ollama ($OLLAMA_TAG, think=false) ---"
SMOKE_PAYLOAD="{\"model\":\"${OLLAMA_TAG}\",\"stream\":false,\"think\":false,\"keep_alive\":-1,\"messages\":[{\"role\":\"user\",\"content\":\"Hi, I had a long day at school.\"}],\"options\":{\"num_ctx\":${OLLAMA_NUM_CTX:-2048},\"num_predict\":60,\"temperature\":0.4,\"num_thread\":${OLLAMA_NUM_THREAD:-3}}}"
if [[ "$HOST_OLLAMA" == "true" ]]; then
  curl -fsS --max-time 90 -H 'Content-Type: application/json' -d "$SMOKE_PAYLOAD" "http://127.0.0.1:11434/api/chat" >/dev/null
  curl -fsS --max-time 25 -H 'Content-Type: application/json' -d "$SMOKE_PAYLOAD" "http://127.0.0.1:11434/api/chat" | python3 -c "import json,sys; d=json.load(sys.stdin); print('Warm reply:', (d.get('message',{}).get('content') or '').strip())"
else
  dc exec -T backend node -e "
    (async () => {
      const url = (process.env.OLLAMA_BASE_URL || 'http://ollama:11434') + '/api/chat';
      const body = JSON.stringify($SMOKE_PAYLOAD);
      // Warm-load once (handles cold disk load)
      await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(90000) });
      // Measure warm turn
      const t0 = Date.now();
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(25000) });
      const d = await r.json();
      const text = (d.message && d.message.content || '').trim();
      if (!text) { console.error('Empty Ollama reply'); process.exit(1); }
      console.log('Warm reply (' + ((Date.now() - t0) / 1000).toFixed(2) + 's):', text);
    })().catch(e => { console.error(e); process.exit(1); });
  "
fi

if [[ "$RUN_BENCHMARKS" == "true" ]]; then
  echo "--- Running post-deploy load benchmark ---"
  if [[ "$HOST_OLLAMA" == "true" ]]; then
    (cd "$ROOT_DIR" && OLLAMA_CHAT_MODEL="$OLLAMA_TAG" bash scripts/check-load.sh)
  else
    echo "    Skipping loopback check-load.sh (Ollama port 11434 is private inside Docker network)."
  fi
fi

echo ""
echo "=============================================================================="
echo " Serevo v4 deployment complete!"
echo "   Active model : $OLLAMA_TAG"
echo "   Backups      : $BACKUP_DIR"
echo "   Rollback info: $BACKUP_DIR/rollback_${STAMP}.txt"
echo "=============================================================================="
